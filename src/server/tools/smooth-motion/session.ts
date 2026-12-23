import 'server-only'

import { isNil } from 'lodash-es'

import { type EngineWorker } from '../onnx/engine-process'
import { engineEntry, spawnEngine } from '../onnx/engine-spawn'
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
  release: () => void
  bufferedBytes: () => number
}

export interface RifeEngineParams {
  modelPath: string
  spawn?: () => EngineWorker | Promise<EngineWorker>
}

function spawnSessionWorker(): Promise<EngineWorker> {
  return spawnEngine(engineEntry('smooth-motion'))
}

interface ReuseBuffers {
  width: number
  height: number
  first: Buffer
  second: Buffer
  output: Uint8ClampedArray
}

interface ReuseParams {
  current: ReuseBuffers | null
  width: number
  height: number
}

interface ToImageParams {
  output: InferOutput
  target: Uint8ClampedArray
}

/**
 * One buffer set per frame size, so a run overwrites instead of allocating.
 */
function reuseFor(params: ReuseParams): ReuseBuffers {
  const { current, width, height } = params

  if (!isNil(current) && current.width === width && current.height === height) {
    return current
  }

  const pixels = width * height

  return {
    width,
    height,
    first: Buffer.allocUnsafe(pixels * 3),
    second: Buffer.allocUnsafe(pixels * 3),
    output: new Uint8ClampedArray(pixels * 4),
  }
}

function rgbInto(target: Uint8Array, image: SmoothImage): void {
  const { data, width, height } = image

  for (let index = 0; index < width * height; index += 1) {
    target[index * 3] = data[index * 4] ?? 0
    target[index * 3 + 1] = data[index * 4 + 1] ?? 0
    target[index * 3 + 2] = data[index * 4 + 2] ?? 0
  }
}

function toImage(params: ToImageParams): SmoothImage {
  const { output, target } = params
  const pixels = output.width * output.height
  const source = new Uint8Array(output.data)
  let data = target

  if (data.length !== pixels * 4) {
    data = new Uint8ClampedArray(pixels * 4)
  }

  for (let index = 0; index < pixels; index += 1) {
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

  let reuse: ReuseBuffers | null = null

  return {
    async run(input, signal) {
      const buffers = reuseFor({
        current: reuse,
        width: input.first.width,
        height: input.first.height,
      })

      reuse = buffers
      rgbInto(buffers.first, input.first)
      rgbInto(buffers.second, input.second)

      return withModel(modelId, async (client: InferClient) => {
        const output = await client.run(
          {
            kind: 'rife',
            width: input.first.width,
            height: input.first.height,
            data: buffers.first,
            data2: buffers.second,
            timestep: input.timestep,
            multipleOf: RIFE_PADDING,
          },
          signal,
        )

        return toImage({ output, target: buffers.output })
      })
    },
    abort() {
      void modelPool.terminate(modelId)
    },
    release() {
      reuse = null
    },
    bufferedBytes() {
      if (isNil(reuse)) {
        return 0
      }

      return reuse.first.length + reuse.second.length + reuse.output.length
    },
  }
}
