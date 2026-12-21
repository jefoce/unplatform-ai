import 'server-only'

import { isNil, isString } from 'lodash-es'

import { INFER_DEADLINE_MS, MODEL_POOL_IDLE_MS } from '@/core/constants'

import type { EngineWorker } from './engine-process'
import { EngineReplyError, type InferReply, RawReplySchema } from './infer-protocol'

export interface InferState {
  worker: EngineWorker | null
  pending: Map<number, PendingInfer>
  nextId: number
}

interface PendingInfer {
  resolve: (reply: InferReply) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
  signal: AbortSignal | undefined
  onAbort: (() => void) | undefined
  onProgress: ((percent: number) => void) | undefined
}

interface HandlerParams {
  state: InferState
  tool: string
  failAll: (error: Error) => void
}

interface SendParams {
  state: InferState
  worker: EngineWorker
  tool: string
  message: Record<string, unknown>
  transfer: ArrayBuffer[]
  signal: AbortSignal | undefined
  failAll: (error: Error) => void
  onProgress?: (percent: number) => void
}

interface FailAllParams {
  state: InferState
  error: Error
}

function toError(error: unknown): Error {
  if (error instanceof Error) {
    return error
  }

  return new Error(String(error))
}

function settlePending(pending: PendingInfer, settle: () => void): void {
  if (!isNil(pending.timer)) {
    clearTimeout(pending.timer)
  }

  if (!isNil(pending.signal) && !isNil(pending.onAbort)) {
    pending.signal.removeEventListener('abort', pending.onAbort)
  }

  settle()
}

function rejectPending(pending: PendingInfer, error: Error): void {
  settlePending(pending, () => {
    pending.reject(error)
  })
}

function resolvePending(pending: PendingInfer, reply: InferReply): void {
  settlePending(pending, () => {
    pending.resolve(reply)
  })
}

/**
 * Stops every pending run with `error`. The caller of the aborted or timed out
 * run terminates the worker, so the pool drops it and the next acquire spawns
 * a fresh child.
 */
export function failAll(params: FailAllParams): void {
  const { state, error } = params
  const pending = [...state.pending.values()]

  state.pending.clear()
  state.worker = null

  for (const entry of pending) {
    rejectPending(entry, error)
  }
}

export function createMessageHandler(params: HandlerParams): (raw: unknown) => void {
  const { state, tool, failAll: fail } = params

  return (raw) => {
    const parsed = RawReplySchema.safeParse(raw)

    if (!parsed.success) {
      fail(new Error(`The ${tool} worker sent an invalid message`))

      return
    }

    const reply = parsed.data
    const pending = state.pending.get(reply.id)

    if (isNil(pending)) {
      return
    }

    if (reply.type === 'progress') {
      if (Number.isFinite(reply.percent)) {
        pending.onProgress?.(reply.percent as number)
      }

      return
    }

    state.pending.delete(reply.id)

    if (reply.type === 'error') {
      let code: string | null = null

      if (isString(reply.code)) {
        code = reply.code
      }

      rejectPending(pending, new EngineReplyError(String(reply.message), code))

      return
    }

    resolvePending(pending, reply)
  }
}

export function sendRequest(params: SendParams): Promise<InferReply> {
  const { state, worker, tool, message, transfer, signal, failAll: fail, onProgress } = params
  const id = state.nextId

  state.nextId += 1

  const onAbort = () => {
    fail(new Error(`The ${tool} run was cancelled`))
    void worker.terminate()
  }

  return new Promise<InferReply>((resolve, reject) => {
    const timer = setTimeout(() => {
      fail(new Error(`The ${tool} engine did not answer in time`))
      void worker.terminate()
    }, INFER_DEADLINE_MS)

    timer.unref()

    const entry: PendingInfer = {
      resolve,
      reject,
      timer,
      signal,
      onAbort: undefined,
      onProgress,
    }

    state.pending.set(id, entry)

    if (!isNil(signal)) {
      entry.onAbort = onAbort
      signal.addEventListener('abort', onAbort, { once: true })
    }

    try {
      worker.postMessage({ idleMs: MODEL_POOL_IDLE_MS, ...message, id }, transfer)
    } catch (error) {
      state.pending.delete(id)
      rejectPending(entry, toError(error))
    }
  })
}
