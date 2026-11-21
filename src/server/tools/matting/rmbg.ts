import 'server-only'

import path from 'node:path'
import { Worker } from 'node:worker_threads'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { MATTING_SESSION_IDLE_MS } from '@/core/constants'
import type { PixelBuffer } from '@/core/tools/tiling/seam'
import { modelMissingError } from '@/core/tools/tool-types'

import { globalState } from '../../global-state'
import type { MattingExecutor, MattingMask } from './engine'

const WORKER_FILE = path.join(
  process.cwd(),
  'src',
  'server',
  'tools',
  'matting',
  'session-worker.mjs',
)

const SessionResultSchema = z.object({
  type: z.literal('result'),
  id: z.number(),
  width: z.number(),
  height: z.number(),
  data: z.instanceof(ArrayBuffer),
})

const SessionErrorSchema = z.object({
  type: z.literal('error'),
  id: z.number(),
  message: z.string(),
})

const SessionReplySchema = z.union([SessionResultSchema, SessionErrorSchema])

type SessionReply = z.infer<typeof SessionReplySchema>

interface PendingMask {
  resolve: (mask: MattingMask) => void
  reject: (error: Error) => void
}

interface SessionState {
  worker: Worker | null
  nextId: number
  pending: Map<number, PendingMask>
}

interface SessionClient {
  runMask: (input: PixelBuffer) => Promise<MattingMask>
}

export interface RmbgParams {
  modelPath: string
  spawn?: () => Worker
}

export class ModelMissingError extends Error {
  readonly modelId: string

  constructor(modelId: string) {
    super(modelMissingError(modelId))
    this.name = 'ModelMissingError'
    this.modelId = modelId
  }
}

function toError(value: unknown): Error {
  if (value instanceof Error) {
    return value
  }

  return new Error(String(value))
}

function takePending(state: SessionState, id: number): PendingMask | undefined {
  const pending = state.pending.get(id)

  if (isNil(pending)) {
    return undefined
  }

  state.pending.delete(id)

  return pending
}

function spawnSessionWorker(): Worker {
  return new Worker(WORKER_FILE)
}

function createSessionClient(spawn: () => Worker, modelPath: string): SessionClient {
  const state: SessionState = { worker: null, nextId: 1, pending: new Map() }

  function resolveReply(reply: SessionReply): void {
    const pending = takePending(state, reply.id)

    if (isNil(pending)) {
      return
    }

    if (reply.type === 'error') {
      pending.reject(new Error(reply.message))

      return
    }

    pending.resolve({
      width: reply.width,
      height: reply.height,
      data: new Float32Array(reply.data),
    })
  }

  function handleMessage(value: unknown): void {
    const parsed = SessionReplySchema.safeParse(value)

    if (parsed.success) {
      resolveReply(parsed.data)
    }
  }

  function failAll(error: Error): void {
    state.worker = null

    for (const pending of state.pending.values()) {
      pending.reject(error)
    }

    state.pending.clear()
  }

  function ensureWorker(): Worker {
    if (!isNil(state.worker)) {
      return state.worker
    }

    const worker = spawn()

    worker.unref()
    worker.on('message', handleMessage)

    worker.on('error', (error) => {
      failAll(toError(error))
    })

    worker.on('exit', (code) => {
      failAll(new Error(`The matting worker exited with code ${code}`))
    })

    state.worker = worker

    return worker
  }

  async function runMask(input: PixelBuffer): Promise<MattingMask> {
    const worker = ensureWorker()
    const id = state.nextId
    const bytes = new Uint8Array(input.data)

    state.nextId += 1

    return new Promise<MattingMask>((resolve, reject) => {
      state.pending.set(id, { resolve, reject })

      try {
        worker.postMessage(
          {
            type: 'mask',
            id,
            modelPath,
            idleMs: MATTING_SESSION_IDLE_MS,
            width: input.width,
            height: input.height,
            channels: input.channels,
            data: bytes.buffer,
          },
          [bytes.buffer],
        )
      } catch (error) {
        state.pending.delete(id)
        reject(toError(error))
      }
    })
  }

  return { runMask }
}

const modelClients = globalState<Map<string, SessionClient>>('mattingSessionClients', () => {
  return new Map()
})

export function createRmbgExecutor(params: RmbgParams): MattingExecutor {
  const { modelPath, spawn } = params

  if (!isNil(spawn)) {
    const client = createSessionClient(spawn, modelPath)

    return {
      async runMask(input: PixelBuffer): Promise<MattingMask> {
        return client.runMask(input)
      },
    }
  }

  let client = modelClients.get(modelPath)

  if (isNil(client)) {
    client = createSessionClient(spawnSessionWorker, modelPath)
    modelClients.set(modelPath, client)
  }

  const shared = client

  return {
    async runMask(input: PixelBuffer): Promise<MattingMask> {
      return shared.runMask(input)
    },
  }
}
