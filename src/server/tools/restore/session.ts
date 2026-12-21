import 'server-only'

import { RESTORE_DENOISE_MODEL_SIDE_PX } from '@/core/constants'

import { type EngineWorker } from '../onnx/engine-process'
import { engineEntry, spawnEngine } from '../onnx/engine-spawn'
import { rgbBuffer, rgbBytes } from '../onnx/image-bytes.mjs'
import { requestImageJob } from '../onnx/image-job'
import { createInferClient, type InferClient } from '../onnx/infer-client'
import { type InferOutput, InferResultSchema } from '../onnx/infer-protocol'
import { modelPool, withModel } from '../onnx/model-pool'
import type { DenoiseExecutor } from './denoise'
import type { RestoreImageExecutor, RestoreJobMessage, RestoreJobReply } from './engine'
import { faceDetectLayout, letterboxImage } from './face-detect-layout.mjs'
import type { DetectedFace, FaceDetector, FaceGenerator } from './faces'
import { type ColorizeExecutor, resizeRgba, type RgbaImage } from './image'

export interface RestoreExecutorParams {
  modelPath: string
  spawn?: () => EngineWorker | Promise<EngineWorker>
}

function spawnSessionWorker(): Promise<EngineWorker> {
  return spawnEngine(engineEntry('restore'))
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

/** @public */
export function createFaceGenerator(params: RestoreExecutorParams): FaceGenerator {
  const modelId = register(params)

  return {
    async run(crop, signal) {
      return withModel(modelId, async (client: InferClient) => {
        const output = await client.run(
          {
            kind: 'gfpgan',
            width: crop.width,
            height: crop.height,
            data: rgbBytes(crop),
            size: crop.width,
          },
          signal,
        )

        return toRgba(output)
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
 * NAFNet SIDD has a fixed 256x256 input. The denoise plan pads every edge
 * tile to that size, so the crop goes in and comes back without scaling.
 */
/** @public */
export function createDenoiser(params: RestoreExecutorParams): DenoiseExecutor {
  const modelId = register(params)

  return {
    async runTile(crop, signal) {
      const restored = await withModel(modelId, async (client: InferClient) => {
        const output = await client.run(
          {
            kind: 'nafnet',
            width: crop.width,
            height: crop.height,
            data: rgbBytes(crop),
            size: RESTORE_DENOISE_MODEL_SIDE_PX,
          },
          signal,
        )

        return toRgba(output)
      })

      return withSourceAlpha({ restored, source: crop })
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

/**
 * Face detector shared by the engine smoke and its focused test.
 * @public
 */
export function createFaceDetector(params: RestoreExecutorParams): FaceDetector {
  const modelId = register(params)

  return {
    async detect(image, signal) {
      return withModel(modelId, async (client: InferClient) => {
        const layout = faceDetectLayout(image.width, image.height, FACE_DETECT_SIDE_PX)

        const fitted = await resizeRgba({
          image,
          width: layout.fitWidth,
          height: layout.fitHeight,
        })

        const input = letterboxImage(fitted, FACE_DETECT_SIDE_PX, layout)

        const output = await client.run(
          {
            kind: 'yunet',
            width: FACE_DETECT_SIDE_PX,
            height: FACE_DETECT_SIDE_PX,
            data: rgbBytes(input),
            size: FACE_DETECT_SIDE_PX,
          },
          signal,
        )

        const data = new Float32Array(output.data)
        // The detector writes the face count as the first value of the vector.
        const count = Math.round(data[0] ?? 0)

        const scale = {
          x: image.width / layout.fitWidth,
          y: image.height / layout.fitHeight,
        }

        const faces: DetectedFace[] = []

        for (let index = 0; index < count; index += 1) {
          const face = decodeFace({ data, index })

          const boxed = {
            box: {
              x: (face.box.x - layout.offsetX) * scale.x,
              y: (face.box.y - layout.offsetY) * scale.y,
              width: face.box.width * scale.x,
              height: face.box.height * scale.y,
            },
            landmarks: face.landmarks.map((point) => {
              return {
                x: (point.x - layout.offsetX) * scale.x,
                y: (point.y - layout.offsetY) * scale.y,
              }
            }),
          }

          faces.push(boxed)
        }

        return faces
      })
    },
  }
}

/**
 * Colorizer for a frame loop.
 * The child predicts the ab plane and the caller joins it.
 */
export function createColorizer(params: RestoreExecutorParams): ColorizeExecutor {
  const modelId = register(params)

  return {
    async run(gray, signal) {
      return withModel(modelId, async (client: InferClient) => {
        const data = rgbBuffer(gray)

        const reply = await client.request({
          message: {
            kind: 'ddcolor',
            modelPath: params.modelPath,
            width: gray.width,
            height: gray.height,
            dtype: 'f32',
            data,
            size: gray.width,
          },
          transfer: [data],
          signal,
        })

        const parsed = InferResultSchema.safeParse(reply)

        if (!parsed.success) {
          throw new Error('The restore worker sent an invalid color plane')
        }

        return {
          width: parsed.data.width,
          height: parsed.data.height,
          data: new Float32Array(parsed.data.data),
        }
      })
    },
  }
}

/**
 * One child runs every model a Restore row needs, so the pipeline stays inside.
 */
export function createRestoreImageExecutor(params: RestoreExecutorParams): RestoreImageExecutor {
  const modelId = register(params)

  return {
    async runImageJob(job: RestoreJobMessage): Promise<RestoreJobReply> {
      return withModel(modelId, async (client: InferClient) => {
        const reply = await requestImageJob({
          client,
          tool: 'restore',
          signal: job.signal,
          onProgress: job.onProgress,
          message: {
            tool: 'restore',
            kind: job.kind,
            sourcePath: job.sourceFile,
            models: job.models,
            tunables: job.tunables,
            maxImagePixels: job.maxImagePixels,
            hasAlpha: job.hasAlpha,
          },
        })

        return {
          data: reply.data,
          width: reply.width,
          height: reply.height,
          ext: reply.ext,
          hasAlpha: reply.hasAlpha,
          isNoFaces: reply.isNoFaces ?? false,
          isGray: reply.isGray ?? true,
          epUsed: reply.epUsed,
        }
      })
    },
  }
}
