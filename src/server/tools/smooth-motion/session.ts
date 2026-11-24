import 'server-only'

import { Worker } from 'node:worker_threads'

import { isNil } from 'lodash-es'

import { SMOOTH_MOTION_SESSION_IDLE_MS } from '@/core/constants'

import { globalState } from '../../global-state'
import { createInferClient, type InferClient, type InferOutput } from '../onnx/infer-client'
import type { SmoothImage } from './smooth-frames'

// Practical-RIFE pads to a multiple of 32 and feeds unit scale.
const RIFE_PADDING = 32

interface RifeParams {
  first: SmoothImage
  second: SmoothImage
  timestep: number
}

export interface RifeEngine {
  run: (params: RifeParams) => Promise<SmoothImage>
}

export interface RifeEngineParams {
  modelPath: string
  spawn?: () => Worker
}

interface ClientParams {
  modelPath: string
  spawn: () => Worker
}

const clients = globalState<Map<string, InferClient>>('smoothMotionSessionClients', () => {
  return new Map()
})

function spawnSessionWorker(): Worker {
  return new Worker(new URL('./session-worker.mjs', import.meta.url))
}

function clientFor(params: ClientParams): InferClient {
  const { modelPath, spawn } = params
  let client = clients.get(modelPath)

  if (isNil(client)) {
    client = createInferClient({
      spawn,
      tool: 'smooth-motion',
      modelPath,
      idleMs: SMOOTH_MOTION_SESSION_IDLE_MS,
    })

    clients.set(modelPath, client)
  }

  return client
}

function rgbBytes(image: SmoothImage): Uint8Array {
  const out = new Uint8Array(image.width * image.height * 3)

  for (let index = 0; index < image.width * image.height; index += 1) {
    out[index * 3] = image.data[index * 4] ?? 0
    out[index * 3 + 1] = image.data[index * 4 + 1] ?? 0
    out[index * 3 + 2] = image.data[index * 4 + 2] ?? 0
  }

  return out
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
  const client = clientFor({
    modelPath: params.modelPath,
    spawn: params.spawn ?? spawnSessionWorker,
  })

  return {
    async run(input) {
      const output = await client.run({
        kind: 'rife',
        width: input.first.width,
        height: input.first.height,
        data: rgbBytes(input.first),
        data2: rgbBytes(input.second),
        timestep: input.timestep,
        multipleOf: RIFE_PADDING,
      })

      return toImage(output)
    },
  }
}
