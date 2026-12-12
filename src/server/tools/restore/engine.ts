import 'server-only'

import { isNil } from 'lodash-es'

import {
  MAX_IMAGE_PIXELS,
  RESTORE_COLOR_THUMB_PX,
  RESTORE_DENOISE_MODEL_SIDE_PX,
  RESTORE_DENOISE_OVERLAP_PX,
  RESTORE_FACE_DETECT_MAX_SIDE_PX,
  RESTORE_FACE_ERODE_PX,
  RESTORE_FACE_FEATHER_PX,
  RESTORE_FACE_MIN_PX,
  RESTORE_MODEL_SIDE_PX,
} from '@/core/constants'
import type { RestoreKind } from '@/core/tools/restore'
import { RESTORE_COLOR_LEVELS } from '@/core/tools/restore-gate'

import { colorizeFromAb } from './color-lab.mjs'
import { type DenoiseExecutor, denoiseImage } from './denoise'
import { type FaceDetector, type FaceGenerator, hasNoFaces, restoreFaces } from './faces'
import {
  type ColorizeExecutor,
  decodeRgba,
  type EncodedImage,
  encodeRgba,
  resizeRaw,
  type RgbaImage,
} from './image'
import type { RestoreModels } from './models'
import { grayRgb, lChannel } from './restore-buffers.mjs'

export interface RestoreEngineSet {
  detector?: FaceDetector
  faceGenerator?: FaceGenerator
  denoiser?: DenoiseExecutor
  colorizer?: ColorizeExecutor
}

export interface RestoreImageParams {
  sourceFile: string
  kind: RestoreKind
  engines: RestoreEngineSet
  hasAlpha: boolean
  signal?: AbortSignal
}

export interface RestoreResult extends EncodedImage {
  isNoFaces: boolean
  isGray?: boolean
}

async function restoreFacesImage(params: RestoreImageParams): Promise<RestoreResult> {
  const { sourceFile, engines, signal } = params

  if (isNil(engines.detector) || isNil(engines.faceGenerator)) {
    throw new Error('The faces engine needs a detector and a generator')
  }

  const image = await decodeRgba(sourceFile)

  const restored = await restoreFaces({
    image,
    detector: engines.detector,
    generator: engines.faceGenerator,
    signal,
  })

  // A restored face is an opaque edit, so it never keeps a source alpha channel.
  const encoded = await encodeRgba({ ...restored.image, hasAlpha: false })

  return { ...encoded, isNoFaces: hasNoFaces(restored) }
}

async function restoreDenoiseImage(params: RestoreImageParams): Promise<RestoreResult> {
  const { sourceFile, engines, hasAlpha, signal } = params

  if (isNil(engines.denoiser)) {
    throw new Error('The denoise engine needs an executor')
  }

  const image = await decodeRgba(sourceFile)
  const restored = await denoiseImage({ image, executor: engines.denoiser, signal })
  const encoded = await encodeRgba({ ...restored, hasAlpha })

  return { ...encoded, isNoFaces: false }
}

interface KeepAlphaParams {
  restored: RgbaImage
  source: RgbaImage
}

/**
 * Colorize predicts colour only, so the source keeps its own transparency.
 */
function keepSourceAlpha(params: KeepAlphaParams): void {
  const { restored, source } = params
  const length = Math.min(restored.data.length, source.data.length)

  for (let index = 3; index < length; index += 4) {
    restored.data[index] = source.data[index] ?? 255
  }
}

async function restoreColorizeImage(params: RestoreImageParams): Promise<RestoreResult> {
  const { sourceFile, engines, hasAlpha, signal } = params

  if (isNil(engines.colorizer)) {
    throw new Error('The colorize engine needs an executor')
  }

  const image = await decodeRgba(sourceFile)

  const l = lChannel(image)

  const gray = await resizeRaw({
    data: grayRgb(l),
    width: image.width,
    height: image.height,
    channels: 3,
    outWidth: RESTORE_MODEL_SIDE_PX,
    outHeight: RESTORE_MODEL_SIDE_PX,
  })

  const predicted = await engines.colorizer.run(
    {
      width: RESTORE_MODEL_SIDE_PX,
      height: RESTORE_MODEL_SIDE_PX,
      data: new Uint8ClampedArray(gray),
    },
    signal,
  )

  const restored = await colorizeFromAb({
    width: image.width,
    height: image.height,
    l,
    ab: predicted,
  })

  if (hasAlpha) {
    keepSourceAlpha({ restored, source: image })
  }

  const encoded = await encodeRgba({ ...restored, hasAlpha })

  return { ...encoded, isNoFaces: false }
}

/**
 * Runs one Restore row.
 * Every row keeps the source size, so width and height never change.
 */
export async function restoreImage(params: RestoreImageParams): Promise<RestoreResult> {
  if (params.kind === 'faces') {
    return restoreFacesImage(params)
  }

  if (params.kind === 'denoise') {
    return restoreDenoiseImage(params)
  }

  return restoreColorizeImage(params)
}

interface RestoreTunables {
  modelSide: number
  denoiseSide: number
  denoiseOverlap: number
  faceDetectSide: number
  faceDetectMaxSide: number
  faceMin: number
  faceErode: number
  faceFeather: number
  colorThumb: number
  colorLevels: number
}

/**
 * Values the child pipeline needs, kept here so the main and child agree.
 */
const RESTORE_TUNABLES = {
  modelSide: RESTORE_MODEL_SIDE_PX,
  denoiseSide: RESTORE_DENOISE_MODEL_SIDE_PX,
  denoiseOverlap: RESTORE_DENOISE_OVERLAP_PX,
  faceDetectSide: 640,
  faceDetectMaxSide: RESTORE_FACE_DETECT_MAX_SIDE_PX,
  faceMin: RESTORE_FACE_MIN_PX,
  faceErode: RESTORE_FACE_ERODE_PX,
  faceFeather: RESTORE_FACE_FEATHER_PX,
  colorThumb: RESTORE_COLOR_THUMB_PX,
  colorLevels: RESTORE_COLOR_LEVELS,
}

export interface RestoreJobMessage {
  sourceFile: string
  kind: RestoreKind
  hasAlpha: boolean
  models: RestoreModels
  tunables: RestoreTunables
  maxImagePixels: number
  signal?: AbortSignal
  onProgress?: (percent: number) => void
}

export interface RestoreJobReply {
  data: ArrayBuffer
  width: number
  height: number
  ext: string
  hasAlpha: boolean
  isNoFaces: boolean
  isGray: boolean
  epUsed?: string
}

export interface RestoreImageExecutor {
  runImageJob(params: RestoreJobMessage): Promise<RestoreJobReply>
}

interface RestoreJobParams {
  sourceFile: string
  kind: RestoreKind
  executor: RestoreImageExecutor
  hasAlpha: boolean
  models: RestoreModels
  signal?: AbortSignal
  onProgress?: (percent: number) => void
}

/**
 * Sends one whole Restore row to the engine child.
 */
export async function restoreImageJob(params: RestoreJobParams): Promise<RestoreResult> {
  const { sourceFile, kind, executor, hasAlpha, models, signal, onProgress } = params

  const reply = await executor.runImageJob({
    sourceFile,
    kind,
    hasAlpha,
    models,
    tunables: RESTORE_TUNABLES,
    maxImagePixels: MAX_IMAGE_PIXELS,
    signal,
    onProgress,
  })

  const ext = reply.ext === 'png' ? 'png' : 'jpg'

  return {
    data: Buffer.from(reply.data),
    ext,
    width: reply.width,
    height: reply.height,
    hasAlpha: reply.hasAlpha,
    isNoFaces: reply.isNoFaces,
    isGray: reply.isGray,
  }
}
