import 'server-only'

import { isNil, isString } from 'lodash-es'

import { INFER_DEADLINE_MS, MODEL_POOL_IDLE_MS } from '@/core/constants'

import { type EngineWorker, exitError } from './engine-process'
import {
  EngineReplyError,
  type InferInput,
  type InferOutput,
  type InferReply,
  type InferRequest,
  InferResultSchema,
  RawReplySchema,
} from './infer-protocol'

interface InferState {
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
}

interface ClientParams {
  spawn: () => EngineWorker
  tool: string
  modelPath: string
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
}

interface InferPost {
  message: Record<string, unknown>
  transfer: ArrayBuffer[]
}

interface FailAllParams {
  state: InferState
  error: Error
}

export interface InferClient {
  run: (input: InferInput, signal?: AbortSignal) => Promise<InferOutput>
  request: (params: InferRequest) => Promise<InferReply>
}

/**
 * Wraps an unknown throw so every rejection is an Error with a message.
 */
function toError(error: unknown): Error {
  if (error instanceof Error) {
    return error
  }

  return new Error(String(error))
}

/**
 * Wraps the worker reply. Both the value and the error path carry the same
 * context so a log line names the tool and the model.
 */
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
function replyCode(value: unknown): string | null {
  if (isString(value)) {
    return value
  }

  return null
}

function failAll(params: FailAllParams): void {
  const { state, error } = params
  const pending = [...state.pending.values()]

  state.pending.clear()
  state.worker = null

  for (const entry of pending) {
    rejectPending(entry, new Error(error.message))
  }
}

function createMessageHandler(params: HandlerParams): (raw: unknown) => void {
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

    state.pending.delete(reply.id)

    if (reply.type === 'error') {
      rejectPending(pending, new EngineReplyError(String(reply.message), replyCode(reply.code)))

      return
    }

    resolvePending(pending, reply)
  }
}

function inferMessage(input: InferInput, modelPath: string): InferPost {
  const bytes = new Uint8Array(input.data)

  const message: Record<string, unknown> = {
    modelPath,
    kind: input.kind,
    width: input.width,
    height: input.height,
    size: input.size,
    multipleOf: input.multipleOf,
    resample: input.resample,
    mean: input.mean,
    std: input.std,
    scale: input.scale,
    timestep: input.timestep,
    data: bytes.buffer,
  }

  const transfer: ArrayBuffer[] = [bytes.buffer]

  if (!isNil(input.mask)) {
    const mask = new Uint8Array(input.mask)

    message.mask = mask.buffer
    transfer.push(mask.buffer)
  }

  if (!isNil(input.data2)) {
    const data2 = new Uint8Array(input.data2)

    message.data2 = data2.buffer
    transfer.push(data2.buffer)
  }

  return { message, transfer }
}

function sendRequest(params: SendParams): Promise<InferReply> {
  const { state, worker, tool, message, transfer, signal, failAll: fail } = params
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

    const entry: PendingInfer = { resolve, reject, timer, signal, onAbort: undefined }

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

export function createInferClient(params: ClientParams): InferClient {
  const { spawn, tool, modelPath } = params
  const state: InferState = { worker: null, pending: new Map(), nextId: 0 }
  const listening = new WeakSet<EngineWorker>()

  function failAllPending(error: Error): void {
    failAll({ state, error })
  }

  function ensureWorker(): EngineWorker {
    if (!isNil(state.worker)) {
      return state.worker
    }

    const worker = spawn()

    if (!listening.has(worker)) {
      listening.add(worker)
      worker.onMessage(createMessageHandler({ state, tool, failAll: failAllPending }))

      worker.onExit((code) => {
        failAllPending(exitError({ tool, isReady: worker.isReady(), code }))
      })
    }

    state.worker = worker

    return worker
  }

  async function run(input: InferInput, signal?: AbortSignal): Promise<InferOutput> {
    if (!isNil(signal) && signal.aborted) {
      throw new Error(`The ${tool} run was cancelled`)
    }

    const worker = ensureWorker()
    const posted = inferMessage(input, modelPath)

    const reply = await sendRequest({
      state,
      worker,
      tool,
      message: posted.message,
      transfer: posted.transfer,
      signal,
      failAll: failAllPending,
    })

    const parsed = InferResultSchema.safeParse(reply)

    if (!parsed.success) {
      throw new Error(`The ${tool} worker sent an invalid message`)
    }

    return {
      width: parsed.data.width,
      height: parsed.data.height,
      channels: parsed.data.channels,
      dtype: parsed.data.dtype,
      data: parsed.data.data,
      epUsed: parsed.data.epUsed,
    }
  }

  async function request(input: InferRequest): Promise<InferReply> {
    const { message, transfer = [], signal } = input

    if (!isNil(signal) && signal.aborted) {
      throw new Error(`The ${tool} run was cancelled`)
    }

    const worker = ensureWorker()

    return sendRequest({
      state,
      worker,
      tool,
      message,
      transfer,
      signal,
      failAll: failAllPending,
    })
  }

  return { run, request }
}
