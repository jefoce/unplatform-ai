import 'server-only'

import { isNil } from 'lodash-es'

import type { DepthMode } from '@/core/models/model-constants'

import { type EngineWorker } from '../onnx/engine-process'
import { engineEntry, spawnEngine } from '../onnx/engine-spawn'
import { rgbBytes } from '../onnx/image-bytes.mjs'
import { requestImageJob } from '../onnx/image-job'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import {
  type DepthImageResult,
  DepthImageResultSchema,
  type DepthScratchResult,
  DepthScratchResultSchema,
} from '../onnx/infer-protocol'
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
  runScratch: (params: DepthScratchParams, signal?: AbortSignal) => Promise<DepthScratchResult>
  runImage: (params: DepthImageParams, signal?: AbortSignal) => Promise<DepthImageResult>
  runImageJob?: (job: BlurImageJob) => Promise<BlurImageJobReply>
}

interface DepthImageParams {
  sourcePath: string
  maxImagePixels: number
  depthMode: DepthMode
  isNearDark: boolean
}

interface DepthScratchParams {
  data: Buffer
  width: number
  height: number
  path: string
  index: number
}

export interface DepthExecutorParams {
  modelPath: string
  size: number
  multipleOf: number
  resample: number
  mean: readonly number[]
  std: readonly number[]
  spawn?: () => EngineWorker | Promise<EngineWorker>
}

function spawnSessionWorker(): Promise<EngineWorker> {
  return spawnEngine(engineEntry('blur-background'))
}

interface RequestDepthMapParams {
  modelId: string
  config: BlurDepthConfig
  image: RgbaImage
  signal?: AbortSignal
}

interface RequestDepthScratchParams {
  modelId: string
  config: BlurDepthConfig
  scratch: DepthScratchParams
  signal?: AbortSignal
}

interface RequestDepthImageParams {
  modelId: string
  config: BlurDepthConfig
  params: DepthImageParams
  signal?: AbortSignal
}

async function requestDepthMap(input: RequestDepthMapParams): Promise<DepthMap> {
  const { modelId, config, image, signal } = input
  const { size, multipleOf, resample, mean, std } = config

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
}

async function requestDepthScratch(input: RequestDepthScratchParams): Promise<DepthScratchResult> {
  const { modelId, config, scratch, signal } = input
  const { modelPath, size, multipleOf, resample, mean, std } = config
  const { data, width, height, path, index } = scratch

  return withModel(modelId, async (client: InferClient) => {
    const reply = await client.request({
      message: {
        kind: 'depth',
        modelPath,
        width,
        height,
        data: new Uint8Array(data).buffer,
        size,
        multipleOf,
        resample,
        mean,
        std,
        scratchPath: path,
        scratchIndex: index,
      },
      signal,
    })

    return DepthScratchResultSchema.parse(reply)
  })
}

async function requestDepthImage(input: RequestDepthImageParams): Promise<DepthImageResult> {
  const { modelId, config, params, signal } = input
  const { modelPath, size, multipleOf, resample, mean, std } = config
  const { sourcePath, maxImagePixels, depthMode, isNearDark } = params

  return withModel(modelId, async (client: InferClient) => {
    const reply = await client.request({
      message: {
        type: 'depth-image',
        modelPath,
        sourcePath,
        maxImagePixels,
        depthMode,
        isNearDark,
        size,
        multipleOf,
        resample,
        mean,
        std,
      },
      signal,
    })

    return DepthImageResultSchema.parse(reply)
  })
}

export function createDepthExecutor(params: DepthExecutorParams): DepthExecutor {
  const { modelPath, spawn } = params

  const modelId = modelPool.register<InferClient>({
    tool: 'blur-background',
    modelPath,
    spawn: spawn ?? spawnSessionWorker,
    createClient: (workerSpawn) => {
      return createInferClient({ spawn: workerSpawn, tool: 'blur-background', modelPath })
    },
  })

  return {
    run(image, signal) {
      return requestDepthMap({ modelId, config: params, image, signal })
    },
    runScratch(scratch, signal) {
      return requestDepthScratch({ modelId, config: params, scratch, signal })
    },
    runImage(job, signal) {
      return requestDepthImage({ modelId, config: params, params: job, signal })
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
