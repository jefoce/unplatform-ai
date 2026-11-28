import 'server-only'

import { isNil } from 'lodash-es'

import type { RestoreKind } from '@/core/tools/restore'

import { type ColorizeExecutor, colorizeImage } from './colorize'
import { type DenoiseExecutor, denoiseImage } from './denoise'
import { type FaceDetector, type FaceGenerator, hasNoFaces, restoreFaces } from './faces'
import { decodeRgba, type EncodedImage, encodeRgba } from './image'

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
}

async function restoreFacesImage(params: RestoreImageParams): Promise<RestoreResult> {
  const { sourceFile, engines, hasAlpha, signal } = params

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

  const encoded = await encodeRgba({ ...restored.image, hasAlpha })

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

async function restoreColorizeImage(params: RestoreImageParams): Promise<RestoreResult> {
  const { sourceFile, engines, hasAlpha, signal } = params

  if (isNil(engines.colorizer)) {
    throw new Error('The colorize engine needs an executor')
  }

  const image = await decodeRgba(sourceFile)
  const restored = await colorizeImage({ image, executor: engines.colorizer, signal })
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
