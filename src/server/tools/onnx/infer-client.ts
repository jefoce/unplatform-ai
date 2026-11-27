import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { INFER_DEADLINE_MS } from '@/core/constants'

import { type EngineWorker, exitError } from './engine-process'

const INFER_DTYPES = ['u8', 'f32'] as const

type InferDtype = (typeof INFER_DTYPES)[number]

const InferResultSchema = z.object({
  type: z.literal('result'),
  id: z.number(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  channels: z.number().int().positive(),
  dtype: z.enum(INFER_DTYPES),
  data: z.instanceof(ArrayBuffer),
})

const InferErrorSchema = z.object({
  type: z.literal('error'),
  id: z.number().nullable(),
  message: z.string(),
})

const InferReplySchema = z.union([InferResultSchema, InferErrorSchema])

interface InferInput {
  kind: string
  width: number
  height: number
  data: Uint8Array
  mask?: Uint8Array
  data2?: Uint8Array
  size?: number
  multipleOf?: number
  resample?: number
  mean?: readonly number[]
  std?: readonly number[]
  scale?: number
  timestep?: number
}

export interface InferOutput {
  width: number
  height: number
  channels: number
  dtype: InferDtype
  data: ArrayBuffer
}

interface PendingInfer {
  resolve: (output: InferOutput) => void
  reject: (error: Error) => void
  timer: NodeJS.Timeout
  signal: AbortSignal | undefined
  onAbort: (() => void) | undefined
}

interface InferState {
  worker: EngineWorker | null
  pending: Map<number, PendingInfer>
  nextId: number
}

export interface InferClient {
  run: (input: InferInput, signal?: AbortSignal) => Promise<InferOutput>
}

interface InferClientParams {
  spawn: () => EngineWorker
  tool: string
  modelPath: string
}

interface PostParams {
  worker: EngineWorker
  modelPath: string
  input: InferInput
  id: number
}

interface MessageHandlerParams {
  state: InferState
  tool: string
  failAll: (error: Error) => void
}

interface StartInferParams {
  state: InferState
  worker: EngineWorker
  tool: string
  modelPath: string
  input: InferInput
  id: number
  signal: AbortSignal | undefined
  failAll: (error: Error) => void
}

function toError(value: unknown): Error {
  if (value instanceof Error) {
    return value
  }

  return new Error(String(value))
}

function detachPending(entry: PendingInfer): void {
  clearTimeout(entry.timer)

  if (!isNil(entry.signal) && !isNil(entry.onAbort)) {
    entry.signal.removeEventListener('abort', entry.onAbort)
  }
}

function resolvePending(entry: PendingInfer, output: InferOutput): void {
  detachPending(entry)
  entry.resolve(output)
}

function rejectPending(entry: PendingInfer, error: Error): void {
  detachPending(entry)
  entry.reject(error)
}

function postInput(params: PostParams): void {
  const { worker, modelPath, input, id } = params
  const bytes = new Uint8Array(input.data)
  const transfer = [bytes.buffer]

  const message: Record<string, unknown> = {
    type: 'infer',
    id,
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

  if (!isNil(input.mask)) {
    const mask = new Uint8Array(input.mask)

    message.mask = mask.buffer
    transfer.push(mask.buffer)
  }

  if (!isNil(input.data2)) {
    const second = new Uint8Array(input.data2)

    message.data2 = second.buffer
    transfer.push(second.buffer)
  }

  worker.postMessage(message, transfer)
}

function createMessageHandler(params: MessageHandlerParams): (raw: unknown) => void {
  const { state, tool, failAll } = params

  return (raw) => {
    const parsed = InferReplySchema.safeParse(raw)

    if (!parsed.success) {
      failAll(new Error(`The ${tool} worker sent an invalid message`))

      return
    }

    const reply = parsed.data
    let pending: PendingInfer | undefined

    if (!isNil(reply.id)) {
      pending = state.pending.get(reply.id)
      state.pending.delete(reply.id)
    }

    if (isNil(pending)) {
      return
    }

    if (reply.type === 'error') {
      rejectPending(pending, new Error(reply.message))

      return
    }

    resolvePending(pending, {
      width: reply.width,
      height: reply.height,
      channels: reply.channels,
      dtype: reply.dtype,
      data: reply.data,
    })
  }
}

function startInfer(params: StartInferParams): Promise<InferOutput> {
  const { state, worker, tool, modelPath, input, id, signal, failAll } = params

  const onAbort = () => {
    // The child keeps the model hot and would deliver the result later. Kill
    // it so a cancelled run leaves nothing running and no result arrives.
    failAll(new Error(`The ${tool} run was cancelled`))
    void worker.terminate()
  }

  return new Promise<InferOutput>((resolve, reject) => {
    const timer = setTimeout(() => {
      failAll(new Error(`The ${tool} engine did not answer in time`))
      void worker.terminate()
    }, INFER_DEADLINE_MS)

    timer.unref()

    const entry: PendingInfer = {
      resolve,
      reject,
      timer,
      signal,
      onAbort: undefined,
    }

    state.pending.set(id, entry)

    if (!isNil(signal)) {
      entry.onAbort = onAbort
      signal.addEventListener('abort', onAbort, { once: true })
    }

    try {
      postInput({ worker, modelPath, input, id })
    } catch (error) {
      state.pending.delete(id)
      rejectPending(entry, toError(error))
    }
  })
}

/**
 * One worker per model, cached across calls. The pool decides when to unload,
 * and the worker reports an exit as an error on the way out.
 */
export function createInferClient(params: InferClientParams): InferClient {
  const { spawn, tool, modelPath } = params
  const state: InferState = { worker: null, pending: new Map(), nextId: 0 }
  const listening = new WeakSet<EngineWorker>()

  function failAll(error: Error): void {
    state.worker = null

    const pending = [...state.pending.values()]

    state.pending.clear()

    for (const entry of pending) {
      rejectPending(entry, error)
    }
  }

  const handleMessage = createMessageHandler({ state, tool, failAll })

  function ensureWorker(): EngineWorker {
    if (!isNil(state.worker)) {
      return state.worker
    }

    const worker = spawn()

    worker.unref()

    if (!listening.has(worker)) {
      listening.add(worker)

      worker.onMessage(handleMessage)

      worker.onError((error) => {
        failAll(toError(error))
      })

      worker.onExit((code) => {
        failAll(exitError({ tool, isReady: worker.isReady(), code }))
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
    const id = state.nextId

    state.nextId += 1

    return startInfer({ state, worker, tool, modelPath, input, id, signal, failAll })
  }

  return { run }
}
