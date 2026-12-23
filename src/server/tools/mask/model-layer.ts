import 'server-only'

import { isNil } from 'lodash-es'

import type { MaskAreaRect } from '@/core/mask/areas'
import type { MaskFrame } from '@/core/mask/frame'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { readRgba, type RgbaPixels } from './pixels'

export interface ImageSize {
  width: number
  height: number
}

export interface PixelBox {
  left: number
  top: number
  width: number
  height: number
}

interface PixelBoxParams {
  rect: MaskAreaRect
  width: number
  height: number
}

/**
 * Turns the normalized mask bounds into pixel edges inside the frame.
 */
export function pixelBox(params: PixelBoxParams): PixelBox {
  const { rect, width, height } = params
  const left = Math.round(rect.x * width)
  const top = Math.round(rect.y * height)

  return {
    left,
    top,
    width: Math.max(1, Math.min(Math.round(rect.w * width), width - left)),
    height: Math.max(1, Math.min(Math.round(rect.h * height), height - top)),
  }
}

interface ModelLayerParams {
  result: Buffer
  box: PixelBox | null
  size: ImageSize
  frame: MaskFrame | null
}

export interface ModelLayer {
  pixels: RgbaPixels
  isFullFrame: boolean
}

interface FramedLayerParams {
  result: Buffer
  frame: MaskFrame
}

const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 }

/**
 * Whether two sizes keep the same aspect within one percent.
 */
function hasSameAspect(first: ImageSize, second: ImageSize): boolean {
  if (first.height === 0 || second.height === 0) {
    return true
  }

  const firstAspect = first.width / first.height
  const secondAspect = second.width / second.height

  return Math.abs(firstAspect - secondAspect) <= Math.max(firstAspect, secondAspect) * 0.01
}

/**
 * Applies the recorded source-to-request transform in reverse. A full frame is
 * scaled to the padded frame then cropped back to the source, an area crop is
 * scaled into its box. A full frame is never contained into a box.
 */
async function readFramedLayer(params: FramedLayerParams): Promise<ModelLayer> {
  const { result, frame } = params
  const box = frame.box

  if (frame.mode === 'area-crop' && !isNil(box)) {
    const sized = await sharpQueue.run(() => {
      return sharp(result, SHARP_INPUT_OPTIONS)
        .resize({ width: box.width, height: box.height, fit: 'fill' })
        .png()
        .toBuffer()
    })

    const placed = await sharpQueue.run(() => {
      return sharp(sized, SHARP_INPUT_OPTIONS)
        .extend({
          top: box.y,
          left: box.x,
          bottom: frame.sourceHeight - box.y - box.height,
          right: frame.sourceWidth - box.x - box.width,
          background: TRANSPARENT,
        })
        .ensureAlpha()
        .png()
        .toBuffer()
    })

    return { pixels: await readRgba(placed), isFullFrame: false }
  }

  const scaled = await sharpQueue.run(() => {
    return sharp(result, SHARP_INPUT_OPTIONS)
      .resize({ width: frame.frameWidth, height: frame.frameHeight, fit: 'fill' })
      .png()
      .toBuffer()
  })

  const cropped = await sharpQueue.run(() => {
    return sharp(scaled, SHARP_INPUT_OPTIONS)
      .extract({
        left: frame.padX,
        top: frame.padY,
        width: frame.sourceWidth,
        height: frame.sourceHeight,
      })
      .ensureAlpha()
      .png()
      .toBuffer()
  })

  return { pixels: await readRgba(cropped), isFullFrame: true }
}

/**
 * Legacy fallback with no frame data: same aspect fills the source, any other
 * aspect goes into the area box, as before the frame was recorded.
 */
async function readLegacyLayer(params: ModelLayerParams): Promise<ModelLayer> {
  const { result, box, size } = params
  const { width, height } = size

  const metadata = await sharpQueue.run(() => {
    return sharp(result, SHARP_INPUT_OPTIONS).metadata()
  })

  const modelSize = { width: metadata.width ?? width, height: metadata.height ?? height }

  if (isNil(box) || hasSameAspect(modelSize, size)) {
    const resized = await sharpQueue.run(() => {
      return sharp(result, SHARP_INPUT_OPTIONS)
        .resize({ width, height, fit: 'fill' })
        .ensureAlpha()
        .png()
        .toBuffer()
    })

    return { pixels: await readRgba(resized), isFullFrame: true }
  }

  const placed = await sharpQueue.run(() => {
    return sharp(result, SHARP_INPUT_OPTIONS)
      .resize({
        width: box.width,
        height: box.height,
        fit: 'contain',
        background: TRANSPARENT,
      })
      .extend({
        top: box.top,
        left: box.left,
        bottom: height - box.top - box.height,
        right: width - box.left - box.width,
        background: TRANSPARENT,
      })
      .ensureAlpha()
      .png()
      .toBuffer()
  })

  return { pixels: await readRgba(placed), isFullFrame: false }
}

export async function readModelLayer(params: ModelLayerParams): Promise<ModelLayer> {
  const { frame } = params

  if (!isNil(frame)) {
    return readFramedLayer({ result: params.result, frame })
  }

  return readLegacyLayer(params)
}
