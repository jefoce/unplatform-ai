import 'server-only'

import { type Worker } from 'node:worker_threads'

import { isNil } from 'lodash-es'
import { z } from 'zod'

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
}

interface InferState {
  worker: Worker | null
  pending: Map<number, PendingInfer>
  nextId: number
}

export interface InferClient {
  run: (input: InferInput) => Promise<InferOutput>
}

interface InferClientParams {
  spawn: () => Worker
  tool: string
  modelPath: string
  idleMs: number
}

interface PostParams {
  worker: Worker
  modelPath: string
  idleMs: number
  input: InferInput
  id: number
}

function toError(value: unknown): Error {
  if (value instanceof Error) {
    return value
  }

  return new Error(String(value))
}

function postInput(params: PostParams): void {
  const { worker, modelPath, idleMs, input, id } = params
  const bytes = new Uint8Array(input.data)
  const transfer = [bytes.buffer]

  const message: Record<string, unknown> = {
    type: 'infer',
    id,
    modelPath,
    idleMs,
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

/**
 * One worker per model, cached across calls. The worker unloads the session
 * after `idleMs` and reports it as an error on the way out.
 */
export function createInferClient(params: InferClientParams): InferClient {
  const { spawn, tool, modelPath, idleMs } = params
  const state: InferState = { worker: null, pending: new Map(), nextId: 0 }

  function failAll(error: Error): void {
    state.worker = null

    const pending = [...state.pending.values()]

    state.pending.clear()

    for (const entry of pending) {
      entry.reject(error)
    }
  }

  function handleMessage(raw: unknown): void {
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
      pending.reject(new Error(reply.message))

      return
    }

    pending.resolve({
      width: reply.width,
      height: reply.height,
      channels: reply.channels,
      dtype: reply.dtype,
      data: reply.data,
    })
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
      failAll(new Error(`The ${tool} worker exited with code ${code}`))
    })

    state.worker = worker

    return worker
  }

  async function run(input: InferInput): Promise<InferOutput> {
    const worker = ensureWorker()
    const id = state.nextId

    state.nextId += 1

    return new Promise<InferOutput>((resolve, reject) => {
      state.pending.set(id, { resolve, reject })

      try {
        postInput({ worker, modelPath, idleMs, input, id })
      } catch (error) {
        state.pending.delete(id)
        reject(toError(error))
      }
    })
  }

  return { run }
}
