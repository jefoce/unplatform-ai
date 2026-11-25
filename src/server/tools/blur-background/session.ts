import 'server-only'

import { Worker } from 'node:worker_threads'

import { createInferClient, type InferClient } from '../onnx/infer-client'
import { modelPool, withModel } from '../onnx/model-pool'
import type { DepthMap, RgbaImage } from './engine'

export interface DepthExecutor {
  run(image: RgbaImage): Promise<DepthMap>
}

export interface DepthExecutorParams {
  modelPath: string
  size: number
  multipleOf: number
  resample: number
  mean: readonly number[]
  std: readonly number[]
  spawn?: () => Worker
}

function spawnSessionWorker(): Worker {
  return new Worker(new URL('./session-worker.mjs', import.meta.url))
}

function rgbBytes(image: RgbaImage): Uint8Array {
  const out = new Uint8Array(image.width * image.height * 3)

  for (let index = 0; index < image.width * image.height; index += 1) {
    out[index * 3] = image.data[index * 4] ?? 0
    out[index * 3 + 1] = image.data[index * 4 + 1] ?? 0
    out[index * 3 + 2] = image.data[index * 4 + 2] ?? 0
  }

  return out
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
    async run(image) {
      return withModel(modelId, async (client: InferClient) => {
        const output = await client.run({
          kind: 'depth',
          width: image.width,
          height: image.height,
          data: rgbBytes(image),
          size,
          multipleOf,
          resample,
          mean,
          std,
        })

        return {
          data: new Float32Array(output.data),
          width: output.width,
          height: output.height,
        }
      })
    },
  }
}
