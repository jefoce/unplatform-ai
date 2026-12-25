import 'server-only'

import { isNil } from 'lodash-es'

import { MAX_IMAGE_PIXELS } from '@/core/constants'
import type { PixelBuffer } from '@/core/tools/tiling/pixel-buffer'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { dilateMask } from '../mask/dilate'
import { cleanUpPaintAlpha, composeResult, encodeResult } from './compose'
import {
  cleanUpBbox,
  type CleanUpCrop,
  cleanUpCrop,
  cropMaskSquare,
  cropSquare,
  type RawImage,
} from './geometry'

/**
 * Square side the clean up models take.
 */
const CLEAN_UP_MODEL_SIDE = 512

/**
 * Dilation the model mask gets at 512, giving it context around the stroke.
 */
const CLEAN_UP_MASK_DILATE_PX = 8

/**
 * Mask values at or below this become 0 after a resize.
 */
const MASK_THRESHOLD = 127

interface CleanUpRunInput {
  image: PixelBuffer
  mask: Uint8Array
}

export interface CleanUpExecutor {
  run(params: CleanUpRunInput, signal?: AbortSignal): Promise<PixelBuffer>
  runImageJob?(params: CleanUpJobParams): Promise<CleanUpImageJobReply>
  close?(): Promise<void>
}

export interface CleanUpResult {
  data: Buffer
  width: number
  height: number
  ext: string
  hasAlpha: boolean
}

interface SourceImage extends RawImage {
  format: string | undefined
  hasAlpha: boolean
}

async function readSource(file: string): Promise<SourceImage> {
  const metadata = await sharpQueue.run(() => {
    return sharp(file, SHARP_INPUT_OPTIONS).metadata()
  })

  const { data, info } = await sharpQueue.run(() => {
    return sharp(file, SHARP_INPUT_OPTIONS).rotate().ensureAlpha().raw().toBuffer({
      resolveWithObject: true,
    })
  })

  return {
    data: Buffer.from(data),
    width: info.width,
    height: info.height,
    format: metadata.format,
    hasAlpha: metadata.hasAlpha ?? false,
  }
}

interface ResizeImageParams {
  data: Uint8ClampedArray
  side: number
  target: number
  kernel: 'lanczos3' | 'nearest'
}

function resizeImage(params: ResizeImageParams): Promise<Buffer> {
  const { data, side, target, kernel } = params

  return sharpQueue.run(() => {
    return sharp(Buffer.from(data), { raw: { width: side, height: side, channels: 3 } })
      .resize(target, target, { kernel })
      .raw()
      .toBuffer()
  })
}

async function resizeMaskToModel(side: number, data: Uint8Array): Promise<Uint8Array> {
  const resized = await sharpQueue.run(() => {
    return sharp(Buffer.from(data), { raw: { width: side, height: side, channels: 1 } })
      .resize(CLEAN_UP_MODEL_SIDE, CLEAN_UP_MODEL_SIDE, { kernel: 'nearest' })
      .toColourspace('b-w')
      .raw()
      .toBuffer()
  })

  const mask = new Uint8Array(resized.length)

  for (const [index, value] of resized.entries()) {
    mask[index] = 0

    if (value > MASK_THRESHOLD) {
      mask[index] = 255
    }
  }

  return dilateMask({
    mask,
    width: CLEAN_UP_MODEL_SIDE,
    height: CLEAN_UP_MODEL_SIDE,
    radius: CLEAN_UP_MASK_DILATE_PX,
  })
}

interface ResizeModelParams {
  image: PixelBuffer
  side: number
}

function resizeModelResult(params: ResizeModelParams): Promise<Buffer> {
  const { image, side } = params

  return sharpQueue.run(() => {
    return sharp(Buffer.from(image.data), {
      raw: { width: image.width, height: image.height, channels: 3 },
    })
      .resize(side, side, { kernel: 'lanczos3' })
      .raw()
      .toBuffer()
  })
}

export interface CleanUpPixelsParams {
  source: RawImage
  mask: Uint8Array
  executor: CleanUpExecutor
  alpha?: Uint8Array
  signal?: AbortSignal
}

/**
 * Inpaints the painted pixels in memory and pastes the result back with a
 * soft edge. Alpha stays inside its painted pixels when passed.
 */
export async function cleanUpPixels(params: CleanUpPixelsParams): Promise<Buffer> {
  const { source, mask, executor, signal } = params
  const bbox = cleanUpBbox({ mask, width: source.width, height: source.height })

  if (isNil(bbox)) {
    throw new Error('The clean up mask is empty')
  }

  const crop: CleanUpCrop = cleanUpCrop({
    imageWidth: source.width,
    imageHeight: source.height,
    bbox,
  })

  const square = cropSquare({ source, crop })
  const squareMask = cropMaskSquare({ mask, imageWidth: source.width, crop })

  const [modelImage, modelMask] = await Promise.all([
    resizeImage({
      data: square,
      side: crop.squareSide,
      target: CLEAN_UP_MODEL_SIDE,
      kernel: 'lanczos3',
    }),
    resizeMaskToModel(crop.squareSide, squareMask),
  ])

  const predicted = await executor.run(
    {
      image: {
        width: CLEAN_UP_MODEL_SIDE,
        height: CLEAN_UP_MODEL_SIDE,
        channels: 3,
        data: new Uint8ClampedArray(modelImage),
      },
      mask: modelMask,
    },
    signal,
  )

  const modelAtCrop = await resizeModelResult({ image: predicted, side: crop.squareSide })

  const alpha =
    params.alpha ?? cleanUpPaintAlpha({ mask, width: source.width, height: source.height })

  return composeResult({ source, model: modelAtCrop, crop, alpha })
}

interface CleanUpImageParams {
  sourceFile: string
  mask: Uint8Array
  executor: CleanUpExecutor
  signal?: AbortSignal
}

/**
 * Inpaints the painted pixels and pastes the result back with a soft edge.
 * Every pixel outside the feathered mask keeps its source bytes.
 */
export async function cleanUpImage(params: CleanUpImageParams): Promise<CleanUpResult> {
  const { sourceFile, mask, executor, signal } = params
  const source = await readSource(sourceFile)
  const pixels = await cleanUpPixels({ source, mask, executor, signal })

  const encoded = await encodeResult({
    pixels,
    width: source.width,
    height: source.height,
    format: source.format,
  })

  return {
    data: encoded.data,
    width: source.width,
    height: source.height,
    ext: encoded.ext,
    hasAlpha: source.hasAlpha,
  }
}

/**
 * Values the child pipeline needs, kept here so the main and child agree.
 */
const CLEAN_UP_TUNABLES = {
  side: CLEAN_UP_MODEL_SIDE,
  maskDilate: CLEAN_UP_MASK_DILATE_PX,
  maskThreshold: MASK_THRESHOLD,
  minCropSide: 512,
  cropMargin: 1.6,
  pasteFeather: 3,
} as const

export interface CleanUpJobParams {
  sourceFile: string
  mask: Uint8Array
  maxImagePixels: number
  tunables: typeof CLEAN_UP_TUNABLES
  signal?: AbortSignal
}

export interface CleanUpImageJobReply {
  data: ArrayBuffer
  width: number
  height: number
  ext: string
  hasAlpha: boolean
}

/**
 * Sends the whole crop, inpaint and paste pipeline to the engine child.
 */
export async function cleanUpImageJob(params: CleanUpImageParams): Promise<CleanUpResult> {
  const { sourceFile, mask, executor, signal } = params

  if (isNil(executor.runImageJob)) {
    throw new Error('The clean up executor cannot run image jobs')
  }

  const reply = await executor.runImageJob({
    sourceFile,
    mask,
    maxImagePixels: MAX_IMAGE_PIXELS,
    tunables: CLEAN_UP_TUNABLES,
    signal,
  })

  return {
    data: Buffer.from(reply.data),
    width: reply.width,
    height: reply.height,
    ext: reply.ext,
    hasAlpha: reply.hasAlpha,
  }
}
