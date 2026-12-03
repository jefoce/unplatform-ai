import 'server-only'

import { engineEntry, type EngineWorker, spawnEngine } from '../onnx/engine-process'
import { rgbBytes } from '../onnx/image-bytes.mjs'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import type { InferOutput } from '../onnx/infer-protocol'
import { modelPool, withModel } from '../onnx/model-pool'
import type { SmoothImage } from './smooth-frames'

// Practical-RIFE pads to a multiple of 32 and feeds unit scale.
const RIFE_PADDING = 32

interface RifeParams {
  first: SmoothImage
  second: SmoothImage
  timestep: number
}

export interface RifeEngine {
  run: (params: RifeParams, signal?: AbortSignal) => Promise<SmoothImage>
  abort: () => void
}

export interface RifeEngineParams {
  modelPath: string
  spawn?: () => EngineWorker
}

function spawnSessionWorker(): EngineWorker {
  return spawnEngine(engineEntry('smooth-motion'))
}

function toImage(output: InferOutput): SmoothImage {
  const data = new Uint8ClampedArray(output.width * output.height * 4)
  const source = new Uint8Array(output.data)

  for (let index = 0; index < output.width * output.height; index += 1) {
    data[index * 4] = source[index * 3] ?? 0
    data[index * 4 + 1] = source[index * 3 + 1] ?? 0
    data[index * 4 + 2] = source[index * 3 + 2] ?? 0
    data[index * 4 + 3] = 255
  }

  return { width: output.width, height: output.height, data }
}

/**
 * Builds one RIFE engine bound to a model path.
 * RIFE 4.x takes two frames plus a timestep and pads to a 32 multiple.
 */
export function createRifeEngine(params: RifeEngineParams): RifeEngine {
  const { modelPath, spawn } = params

  const modelId = modelPool.register<InferClient>({
    tool: 'smooth-motion',
    modelPath,
    spawn: spawn ?? spawnSessionWorker,
    createClient: (workerSpawn) => {
      return createInferClient({ spawn: workerSpawn, tool: 'smooth-motion', modelPath })
    },
  })

  return {
    async run(input, signal) {
      return withModel(modelId, async (client: InferClient) => {
        const output = await client.run(
          {
            kind: 'rife',
            width: input.first.width,
            height: input.first.height,
            data: rgbBytes(input.first),
            data2: rgbBytes(input.second),
            timestep: input.timestep,
            multipleOf: RIFE_PADDING,
          },
          signal,
        )

        return toImage(output)
      })
    },
    abort() {
      void modelPool.terminate(modelId)
    },
  }
}
