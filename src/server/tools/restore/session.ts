import 'server-only'

import { Worker } from 'node:worker_threads'

import { RESTORE_DENOISE_MODEL_SIDE_PX } from '@/core/constants'

import { createInferClient, type InferClient, type InferOutput } from '../onnx/infer-client'
import { modelPool, withModel } from '../onnx/model-pool'
import { rgbBytes } from '../onnx/tensors.mjs'
import type { AbPlane, ColorizeExecutor } from './colorize'
import type { DenoiseExecutor } from './denoise'
import type { DetectedFace, FaceDetector, FaceGenerator } from './faces'
import { resizeRgba, type RgbaImage } from './image'

export interface RestoreExecutorParams {
  modelPath: string
  spawn?: () => Worker
}

function spawnSessionWorker(): Worker {
  return new Worker(new URL('./session-worker.mjs', import.meta.url))
}

function register(params: RestoreExecutorParams): string {
  const { modelPath, spawn } = params

  return modelPool.register<InferClient>({
    tool: 'restore',
    modelPath,
    spawn: spawn ?? spawnSessionWorker,
    createClient: (workerSpawn) => {
      return createInferClient({ spawn: workerSpawn, tool: 'restore', modelPath })
    },
  })
}

function toRgba(output: InferOutput): RgbaImage {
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

export function createFaceGenerator(params: RestoreExecutorParams): FaceGenerator {
  const modelId = register(params)

  return {
    async run(crop) {
      return withModel(modelId, async (client: InferClient) => {
        const output = await client.run({
          kind: 'gfpgan',
          width: crop.width,
          height: crop.height,
          data: rgbBytes(crop),
          size: crop.width,
        })

        return toRgba(output)
      })
    },
  }
}

export function createColorizer(params: RestoreExecutorParams): ColorizeExecutor {
  const modelId = register(params)

  return {
    async run(gray) {
      return withModel(modelId, async (client: InferClient) => {
        const output = await client.run({
          kind: 'ddcolor',
          width: gray.width,
          height: gray.height,
          data: rgbBytes(gray),
          size: gray.width,
        })

        const data = new Uint8Array(output.data)

        const plane: AbPlane = {
          width: output.width,
          height: output.height,
          data,
        }

        return plane
      })
    },
  }
}

interface WithAlphaParams {
  restored: RgbaImage
  source: RgbaImage
}

/**
 * Denoise leaves alpha alone, and the model output has none.
 */
function withSourceAlpha(params: WithAlphaParams): RgbaImage {
  const { restored, source } = params
  const data = new Uint8ClampedArray(restored.data)

  for (let index = 0; index < source.width * source.height; index += 1) {
    data[index * 4 + 3] = source.data[index * 4 + 3] ?? 255
  }

  return { width: restored.width, height: restored.height, data }
}

/**
 * NAFNet SIDD has a fixed 256x256 input, so a 512 tile is resized for the pass
 * and resized back before blending.
 */
export function createDenoiser(params: RestoreExecutorParams): DenoiseExecutor {
  const modelId = register(params)

  return {
    async runTile(crop) {
      const isModelSize =
        crop.width === RESTORE_DENOISE_MODEL_SIDE_PX &&
        crop.height === RESTORE_DENOISE_MODEL_SIDE_PX

      let modelCrop = crop

      if (!isModelSize) {
        modelCrop = await resizeRgba({
          image: crop,
          width: RESTORE_DENOISE_MODEL_SIDE_PX,
          height: RESTORE_DENOISE_MODEL_SIDE_PX,
        })
      }

      const restored = await withModel(modelId, async (client: InferClient) => {
        const output = await client.run({
          kind: 'nafnet',
          width: modelCrop.width,
          height: modelCrop.height,
          data: rgbBytes(modelCrop),
          size: RESTORE_DENOISE_MODEL_SIDE_PX,
        })

        return toRgba(output)
      })

      if (isModelSize) {
        return withSourceAlpha({ restored, source: crop })
      }

      const resized = await resizeRgba({
        image: restored,
        width: crop.width,
        height: crop.height,
      })

      return withSourceAlpha({ restored: resized, source: crop })
    },
  }
}

interface DecodeFaceParams {
  data: Float32Array
  index: number
}

function decodeFace(params: DecodeFaceParams): DetectedFace {
  const { data, index } = params
  const base = 1 + index * 15
  const x1 = data[base] ?? 0
  const y1 = data[base + 1] ?? 0
  const x2 = data[base + 2] ?? 0
  const y2 = data[base + 3] ?? 0
  const landmarks = []

  for (let point = 0; point < 5; point += 1) {
    landmarks.push({
      x: data[base + 5 + point * 2] ?? 0,
      y: data[base + 6 + point * 2] ?? 0,
    })
  }

  return {
    box: { x: x1, y: y1, width: x2 - x1, height: y2 - y1 },
    landmarks,
  }
}

const FACE_DETECT_SIDE_PX = 640

interface FaceScale {
  x: number
  y: number
}

function scaledFace(face: DetectedFace, scale: FaceScale): DetectedFace {
  return {
    box: {
      x: face.box.x * scale.x,
      y: face.box.y * scale.y,
      width: face.box.width * scale.x,
      height: face.box.height * scale.y,
    },
    landmarks: face.landmarks.map((point) => {
      return { x: point.x * scale.x, y: point.y * scale.y }
    }),
  }
}

export function createFaceDetector(params: RestoreExecutorParams): FaceDetector {
  const modelId = register(params)

  return {
    async detect(image) {
      return withModel(modelId, async (client: InferClient) => {
        const square = await resizeRgba({
          image,
          width: FACE_DETECT_SIDE_PX,
          height: FACE_DETECT_SIDE_PX,
        })

        const output = await client.run({
          kind: 'yunet',
          width: FACE_DETECT_SIDE_PX,
          height: FACE_DETECT_SIDE_PX,
          data: rgbBytes(square),
          size: FACE_DETECT_SIDE_PX,
        })

        const data = new Float32Array(output.data)
        const count = output.height

        const scale = {
          x: image.width / FACE_DETECT_SIDE_PX,
          y: image.height / FACE_DETECT_SIDE_PX,
        }

        const faces: DetectedFace[] = []

        for (let index = 0; index < count; index += 1) {
          faces.push(scaledFace(decodeFace({ data, index }), scale))
        }

        return faces
      })
    },
  }
}
