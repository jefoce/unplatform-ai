import 'server-only'

import { Worker } from 'node:worker_threads'

import { isNil } from 'lodash-es'

import { BLUR_SESSION_IDLE_MS } from '@/core/constants'

import { globalState } from '../../global-state'
import { createInferClient, type InferClient } from '../onnx/infer-client'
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

interface ClientParams {
  modelPath: string
  spawn: () => Worker
}

function spawnSessionWorker(): Worker {
  return new Worker(new URL('./session-worker.mjs', import.meta.url))
}

const clients = globalState<Map<string, InferClient>>('blurSessionClients', () => {
  return new Map()
})

function clientFor(params: ClientParams): InferClient {
  const { modelPath, spawn } = params
  let client = clients.get(modelPath)

  if (isNil(client)) {
    client = createInferClient({
      spawn,
      tool: 'blur-background',
      modelPath,
      idleMs: BLUR_SESSION_IDLE_MS,
    })

    clients.set(modelPath, client)
  }

  return client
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
  const client = clientFor({ modelPath, spawn: spawn ?? spawnSessionWorker })

  return {
    async run(image) {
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
    },
  }
}
