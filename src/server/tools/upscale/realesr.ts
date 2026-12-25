import 'server-only'

import { z } from 'zod'

import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'
import { ModelMissingError as CoreModelMissingError } from '@/core/tools/tool-errors'

import { type EngineWorker } from '../onnx/engine-process'
import { engineEntry, spawnEngine } from '../onnx/engine-spawn'
import { requestImageJob } from '../onnx/image-job'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import { modelPool, withModel } from '../onnx/model-pool'
import type { RunTileParams, TileExecutor, UpscaleJobParams, UpscaleJobReply } from './engine'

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
  runImageJob: (job: UpscaleJobParams) => Promise<UpscaleJobReply>
  describe: () => Promise<ModelSize>
}

export interface RealEsrParams {
  modelPath: string
  spawn?: () => EngineWorker | Promise<EngineWorker>
}

export class ModelMissingError extends CoreModelMissingError {
  constructor(modelId: string) {
    super([modelId])
  }

  get modelId(): string {
    return this.models[0]?.id ?? ''
  }
}

function spawnSessionWorker(): Promise<EngineWorker> {
  return spawnEngine(engineEntry('upscale'))
}

interface SessionClientParams {
  spawn: () => EngineWorker | Promise<EngineWorker>
  modelPath: string
  isMock?: boolean
}

function createSessionClient(params: SessionClientParams): SessionClient {
  const { spawn, modelPath, isMock = false } = params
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

  async function runImageJob(job: UpscaleJobParams): Promise<UpscaleJobReply> {
    const reply = await requestImageJob({
      client,
      tool: 'upscale',
      signal: job.signal,
      onProgress: job.onProgress,
      message: {
        modelPath,
        sourcePath: job.source,
        scale: job.scale,
        plan: job.plan,
        tileSize: job.tileSize,
        overlap: job.overlap,
        format: job.format,
        maxImagePixels: job.maxImagePixels,
        mock: isMock || job.mock === true,
      },
    })

    return {
      data: reply.data,
      ext: reply.ext,
      width: reply.width,
      height: reply.height,
      hasAlpha: reply.hasAlpha,
    }
  }

  return { runTile, runImageJob, describe }
}

/**
 * A child-backed mock executor, so mock tool runs never decode in the main process.
 */
export function createMockEsrExecutor(): TileExecutor {
  const modelPath = '@mock/upscale'

  const modelId = modelPool.register<SessionClient>({
    tool: 'upscale',
    modelPath,
    spawn: spawnSessionWorker,
    createClient: (workerSpawn) => {
      return createSessionClient({ spawn: workerSpawn, modelPath, isMock: true })
    },
  })

  return {
    async runTile(): Promise<PixelBuffer> {
      throw new Error('Mock upscale runs whole image jobs only')
    },
    async runImageJob(job: UpscaleJobParams): Promise<UpscaleJobReply> {
      return withModel(modelId, (client: SessionClient) => {
        return client.runImageJob(job)
      })
    },
  }
}

export function createRealEsrExecutor(params: RealEsrParams): TileExecutor {
  const { modelPath, spawn } = params

  const modelId = modelPool.register<SessionClient>({
    tool: 'upscale',
    modelPath,
    spawn: spawn ?? spawnSessionWorker,
    createClient: (workerSpawn) => {
      return createSessionClient({ spawn: workerSpawn, modelPath })
    },
  })

  return {
    async runTile(input: PixelBuffer, params: RunTileParams): Promise<PixelBuffer> {
      return withModel(modelId, (client: SessionClient) => {
        return client.runTile(input, params)
      })
    },
    async runImageJob(job: UpscaleJobParams): Promise<UpscaleJobReply> {
      return withModel(modelId, (client: SessionClient) => {
        return client.runImageJob(job)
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
