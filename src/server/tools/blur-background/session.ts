import 'server-only'

import { engineEntry, type EngineWorker, spawnEngine } from '../onnx/engine-process'
import { rgbBytes } from '../onnx/image-bytes.mjs'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import { modelPool, withModel } from '../onnx/model-pool'
import type { DepthMap, RgbaImage } from './engine'

export interface DepthExecutor {
  run: (image: RgbaImage, signal?: AbortSignal) => Promise<DepthMap>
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
  }
}
