import 'server-only'

import { isNil } from 'lodash-es'

import type { DepthMode } from '@/core/models/model-constants'

import { engineEntry, type EngineWorker, spawnEngine } from '../onnx/engine-process'
import { rgbBytes } from '../onnx/image-bytes.mjs'
import { requestImageJob } from '../onnx/image-job'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import { modelPool, withModel } from '../onnx/model-pool'
import type { DepthMap, RgbaImage } from './engine'

export interface BlurDepthConfig {
  modelPath: string
  size: number
  multipleOf: number
  resample: number
  mean: readonly number[]
  std: readonly number[]
}

interface BlurImageJob {
  sourceFile: string
  strength: number
  focus?: number
  depth: BlurDepthConfig
  depthMode: DepthMode
  subjectMask?: ArrayBuffer
  previewMaxSide: number
  maxImagePixels: number
  signal?: AbortSignal
}

interface BlurImageJobReply {
  data: ArrayBuffer
  width: number
  height: number
  ext: string
  hasAlpha: boolean
  epUsed?: string
}

export interface DepthExecutor {
  run: (image: RgbaImage, signal?: AbortSignal) => Promise<DepthMap>
  runImageJob?: (job: BlurImageJob) => Promise<BlurImageJobReply>
}

export interface DepthExecutorParams {
  modelPath: string
  size: number
  multipleOf: number
  resample: number
  mean: readonly number[]
  std: readonly number[]
  spawn?: () => EngineWorker
}

function spawnSessionWorker(): EngineWorker {
  return spawnEngine(engineEntry('blur-background'))
}

export function createDepthExecutor(params: DepthExecutorParams): DepthExecutor {
  const { modelPath, size, multipleOf, resample, mean, std, spawn } = params

  const modelId = modelPool.register<InferClient>({
    tool: 'blur-background',
    modelPath,
    spawn: spawn ?? spawnSessionWorker,
    createClient: (workerSpawn) => {
      return createInferClient({ spawn: workerSpawn, tool: 'blur-background', modelPath })
    },
  })

  return {
    async run(image, signal) {
      return withModel(modelId, async (client: InferClient) => {
        const output = await client.run(
          {
            kind: 'depth',
            width: image.width,
            height: image.height,
            data: rgbBytes(image),
            size,
            multipleOf,
            resample,
            mean,
            std,
          },
          signal,
        )

        return {
          data: new Float32Array(output.data),
          width: output.width,
          height: output.height,
        }
      })
    },
    async runImageJob(job: BlurImageJob): Promise<BlurImageJobReply> {
      return withModel(modelId, async (client: InferClient) => {
        const reply = await requestImageJob({
          client,
          tool: 'blur-background',
          signal: job.signal,
          message: {
            tool: 'blur-background',
            sourcePath: job.sourceFile,
            strength: job.strength,
            focus: job.focus,
            depth: job.depth,
            depthMode: job.depthMode,
            subjectMask: job.subjectMask,
            previewMaxSide: job.previewMaxSide,
            maxImagePixels: job.maxImagePixels,
          },
        })

        if (isNil(reply.ext)) {
          throw new Error('The blur worker returned no encoded image')
        }

        return {
          data: reply.data,
          width: reply.width,
          height: reply.height,
          ext: reply.ext,
          hasAlpha: reply.hasAlpha ?? false,
          epUsed: reply.epUsed,
        }
      })
    },
  }
}
