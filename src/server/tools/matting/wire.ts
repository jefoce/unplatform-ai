import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { type EngineWorker, exitError } from '../onnx/engine-process'

const SessionResultSchema = z.object({
  type: z.literal('result'),
  id: z.number(),
  width: z.number(),
  height: z.number(),
  epUsed: z.string(),
  data: z.instanceof(ArrayBuffer),
})

const SessionMetaSchema = z.object({
  type: z.literal('meta'),
  id: z.number(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  epUsed: z.string(),
})

const SessionErrorSchema = z.object({
  type: z.literal('error'),
  id: z.number(),
  message: z.string(),
  code: z.string().optional(),
})

const SessionReplySchema = z.union([SessionResultSchema, SessionMetaSchema, SessionErrorSchema])

export type SessionReply = z.infer<typeof SessionReplySchema>

interface PendingReply {
  resolve: (reply: SessionReply) => void
  reject: (error: Error) => void
}

export interface SessionChannel {
  send: (message: Record<string, unknown>, transfer: ArrayBuffer[]) => Promise<SessionReply>
}

/**
 * Worker reply that failed, with the role's own error code when it set one.
 */
export class SessionReplyError extends Error {
  readonly code: string | null

  constructor(message: string, code: string | null) {
    super(message)
    this.name = 'SessionReplyError'
    this.code = code
  }
}

function toError(value: unknown): Error {
  if (value instanceof Error) {
    return value
  }

  return new Error(String(value))
}

export function createWorkerChannel(
  spawn: () => EngineWorker,
  onReply: (reply: SessionReply) => void,
): SessionChannel {
  const pending = new Map<number, PendingReply>()
  let worker: EngineWorker | null = null
  let nextId = 1

  function failAll(error: Error): void {
    worker = null

    for (const request of pending.values()) {
      request.reject(error)
    }

    pending.clear()
  }

  function handleMessage(value: unknown): void {
    const parsed = SessionReplySchema.safeParse(value)

    if (!parsed.success) {
      return
    }

    const reply = parsed.data
    const request = pending.get(reply.id)

    if (isNil(request)) {
      return
    }

    pending.delete(reply.id)

    if (reply.type === 'error') {
      request.reject(new SessionReplyError(reply.message, reply.code ?? null))

      return
    }

    onReply(reply)
    request.resolve(reply)
  }

  function ensureWorker(): EngineWorker {
    if (!isNil(worker)) {
      return worker
    }

    const created = spawn()

    created.unref()
    created.onMessage(handleMessage)

    created.onError((error) => {
      failAll(toError(error))
    })

    created.onExit((code) => {
      failAll(exitError({ tool: 'matting', isReady: created.isReady(), code }))
    })

    worker = created

    return created
  }

  async function send(
    message: Record<string, unknown>,
    transfer: ArrayBuffer[],
  ): Promise<SessionReply> {
    const target = ensureWorker()
    const id = nextId

    nextId += 1

    return new Promise<SessionReply>((resolve, reject) => {
      pending.set(id, { resolve, reject })

      try {
        target.postMessage({ ...message, id }, transfer)
      } catch (error) {
        pending.delete(id)
        reject(toError(error))
      }
    })
  }

  return { send }
}
