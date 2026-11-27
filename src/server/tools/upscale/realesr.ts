import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { PixelBuffer } from '@/core/tools/tiling/seam'
import type { UpscaleScale } from '@/core/tools/tiling/tile-plan'
import { ModelMissingError as CoreModelMissingError } from '@/core/tools/tool-errors'

import { engineEntry, type EngineWorker, exitError, spawnEngine } from '../onnx/engine-process'
import { modelPool, withModel } from '../onnx/model-pool'
import type { TileExecutor } from './engine'

const SessionResultSchema = z.object({
  type: z.literal('result'),
  id: z.number(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  channels: z.union([z.literal(3), z.literal(4)]),
  data: z.instanceof(ArrayBuffer),
})

const SessionDescribeSchema = z.object({
  type: z.literal('describe'),
  id: z.number(),
  width: z.number().int().nonnegative(),
  height: z.number().int().nonnegative(),
})

const SessionErrorSchema = z.object({
  type: z.literal('error'),
  id: z.number().nullable(),
  message: z.string(),
})

const SessionReplySchema = z.union([SessionResultSchema, SessionDescribeSchema, SessionErrorSchema])

type SessionReply = z.infer<typeof SessionReplySchema>

interface ModelSize {
  width: number
  height: number
}

interface PendingCall {
  resolve: (value: PixelBuffer | ModelSize) => void
  reject: (error: Error) => void
}

interface SessionState {
  worker: EngineWorker | null
  pending: Map<number, PendingCall>
  nextId: number
}

interface SessionClient {
  runTile: (input: PixelBuffer, scale: UpscaleScale) => Promise<PixelBuffer>
  describe: () => Promise<ModelSize>
}

export interface RealEsrParams {
  modelPath: string
  spawn?: () => EngineWorker
}

export class ModelMissingError extends CoreModelMissingError {
  constructor(modelId: string) {
    super([modelId])
  }

  get modelId(): string {
    return this.models[0]?.id ?? ''
  }
}

function toError(value: unknown): Error {
  if (value instanceof Error) {
    return value
  }

  return new Error(String(value))
}

function takePending(state: SessionState, id: number | null): PendingCall | undefined {
  if (isNil(id)) {
    return undefined
  }

  const pending = state.pending.get(id)

  state.pending.delete(id)

  return pending
}

function spawnSessionWorker(): EngineWorker {
  return spawnEngine(engineEntry('upscale'))
}

function failAll(state: SessionState, error: Error): void {
  state.worker = null

  const pending = [...state.pending.values()]

  state.pending.clear()

  for (const entry of pending) {
    entry.reject(error)
  }
}

function resolveReply(state: SessionState, reply: SessionReply): void {
  if (reply.type === 'error') {
    takePending(state, reply.id)?.reject(new Error(reply.message))

    return
  }

  if (reply.type === 'describe') {
    takePending(state, reply.id)?.resolve({ width: reply.width, height: reply.height })

    return
  }

  takePending(state, reply.id)?.resolve({
    width: reply.width,
    height: reply.height,
    channels: reply.channels,
    data: new Uint8ClampedArray(reply.data),
  })
}

interface EnsureWorkerParams {
  state: SessionState
  spawn: () => EngineWorker
  handleMessage: (raw: unknown) => void
}

function ensureWorker(params: EnsureWorkerParams): EngineWorker {
  const { state, spawn, handleMessage } = params

  if (!isNil(state.worker)) {
    return state.worker
  }

  const worker = spawn()

  worker.unref()
  worker.onMessage(handleMessage)

  worker.onError((error) => {
    failAll(state, toError(error))
  })

  worker.onExit((code) => {
    failAll(state, exitError({ tool: 'upscale', isReady: worker.isReady(), code }))
  })

  state.worker = worker

  return worker
}

function createSessionClient(spawn: () => EngineWorker, modelPath: string): SessionClient {
  const state: SessionState = { worker: null, pending: new Map(), nextId: 0 }

  function handleMessage(raw: unknown): void {
    const parsed = SessionReplySchema.safeParse(raw)

    if (!parsed.success) {
      failAll(state, new Error('The upscale worker sent an invalid message'))

      return
    }

    resolveReply(state, parsed.data)
  }

  function openWorker(): EngineWorker {
    return ensureWorker({ state, spawn, handleMessage })
  }

  async function runTile(input: PixelBuffer, scale: UpscaleScale): Promise<PixelBuffer> {
    const worker = openWorker()
    const id = state.nextId
    const bytes = new Uint8Array(input.data)

    state.nextId += 1

    return new Promise<PixelBuffer>((resolve, reject) => {
      state.pending.set(id, {
        resolve: (value) => {
          if ('data' in value) {
            resolve(value)
          }
        },
        reject,
      })

      try {
        worker.postMessage(
          {
            type: 'tile',
            id,
            modelPath,
            width: input.width,
            height: input.height,
            channels: input.channels,
            scale,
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

  async function describe(): Promise<ModelSize> {
    const worker = openWorker()
    const id = state.nextId

    state.nextId += 1

    return new Promise<ModelSize>((resolve, reject) => {
      state.pending.set(id, {
        resolve: (value) => {
          if (!('data' in value)) {
            resolve(value)
          }
        },
        reject,
      })

      try {
        worker.postMessage({ type: 'describe', id, modelPath })
      } catch (error) {
        state.pending.delete(id)
        reject(toError(error))
      }
    })
  }

  return { runTile, describe }
}

export function createRealEsrExecutor(params: RealEsrParams): TileExecutor {
  const { modelPath, spawn } = params

  const modelId = modelPool.register<SessionClient>({
    tool: 'upscale',
    modelPath,
    spawn: spawn ?? spawnSessionWorker,
    createClient: (workerSpawn) => {
      return createSessionClient(workerSpawn, modelPath)
    },
  })

  return {
    async runTile(input: PixelBuffer, scale: UpscaleScale): Promise<PixelBuffer> {
      return withModel(modelId, (client: SessionClient) => {
        return client.runTile(input, scale)
      })
    },
    async tileSize(): Promise<number> {
      const size = await withModel(modelId, (client: SessionClient) => {
        return client.describe()
      })

      return size.width
    },
  }
}
