import 'server-only'

import { z } from 'zod'

import type { PixelBuffer } from '@/core/tools/tiling/seam'
import { ModelMissingError as CoreModelMissingError } from '@/core/tools/tool-errors'

import { engineEntry, type EngineWorker, spawnEngine } from '../onnx/engine-process'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import { modelPool, withModel } from '../onnx/model-pool'
import type { RunTileParams, TileExecutor } from './engine'

const TileReplySchema = z.object({
  type: z.literal('result'),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  channels: z.union([z.literal(3), z.literal(4)]),
  data: z.instanceof(ArrayBuffer),
})

const DescribeReplySchema = z.object({
  type: z.literal('describe'),
  width: z.number().int().nonnegative(),
  height: z.number().int().nonnegative(),
})

interface ModelSize {
  width: number
  height: number
}

interface SessionClient {
  runTile: (input: PixelBuffer, params: RunTileParams) => Promise<PixelBuffer>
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

function spawnSessionWorker(): EngineWorker {
  return spawnEngine(engineEntry('upscale'))
}

function createSessionClient(spawn: () => EngineWorker, modelPath: string): SessionClient {
  const client: InferClient = createInferClient({ spawn, tool: 'upscale', modelPath })

  async function runTile(input: PixelBuffer, params: RunTileParams): Promise<PixelBuffer> {
    const { scale, signal } = params
    const bytes = new Uint8Array(input.data)

    const reply = await client.request({
      message: {
        type: 'tile',
        modelPath,
        width: input.width,
        height: input.height,
        channels: input.channels,
        scale,
        data: bytes.buffer,
      },
      transfer: [bytes.buffer],
      signal,
    })

    const parsed = TileReplySchema.safeParse(reply)

    if (!parsed.success) {
      throw new Error('The upscale worker returned the wrong reply for a tile')
    }

    return {
      width: parsed.data.width,
      height: parsed.data.height,
      channels: parsed.data.channels,
      data: new Uint8ClampedArray(parsed.data.data),
    }
  }

  async function describe(): Promise<ModelSize> {
    const reply = await client.request({ message: { type: 'describe', modelPath } })
    const parsed = DescribeReplySchema.safeParse(reply)

    if (!parsed.success) {
      throw new Error('The upscale worker returned the wrong reply for model info')
    }

    return { width: parsed.data.width, height: parsed.data.height }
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
    async runTile(input: PixelBuffer, params: RunTileParams): Promise<PixelBuffer> {
      return withModel(modelId, (client: SessionClient) => {
        return client.runTile(input, params)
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
