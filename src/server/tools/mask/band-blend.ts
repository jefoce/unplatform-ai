import 'server-only'

import { clamp, isNil } from 'lodash-es'

import type { RgbaPixels } from './pixels'

export interface BandBlendParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
  geometric: Uint8Array
}

export interface PixelBounds {
  left: number
  top: number
  right: number
  bottom: number
}

export interface CropRectParams {
  bounds: PixelBounds
  width: number
  height: number
  marginPx: number
}

export interface BandPixel {
  offset: number
  x: number
  y: number
}

interface BandBoundsParams {
  geometric: Uint8Array
  width: number
  height: number
}

interface EffectiveWeightParams {
  alpha: Uint8Array
  model: RgbaPixels
  index: number
}

interface CropPixelsParams {
  pixels: RgbaPixels
  rect: PixelBounds
}

interface CollectBandPixelsParams {
  geometric: Uint8Array
  model: RgbaPixels
  width: number
  bounds: PixelBounds
}

/**
 * True when the geometric mask is between clear and opaque.
 */
export function isBandValue(value: number): boolean {
  return value > 0 && value < 255
}

/**
 * Pixel bounds of the geometric feather band, null when it has no pixel.
 */
export function bandBounds(params: BandBoundsParams): PixelBounds | null {
  const { geometric, width, height } = params
  let left = width
  let top = height
  let right = -1
  let bottom = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!isBandValue(geometric[y * width + x] ?? 0)) {
        continue
      }

      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }

  if (right < 0) {
    return null
  }

  return { left, top, right, bottom }
}

export function cropRect(params: CropRectParams): PixelBounds {
  const { bounds, width, height, marginPx } = params

  return {
    left: Math.max(0, bounds.left - marginPx),
    top: Math.max(0, bounds.top - marginPx),
    right: Math.min(width, bounds.right + 1 + marginPx),
    bottom: Math.min(height, bounds.bottom + 1 + marginPx),
  }
}

/**
 * Model coverage times the final mask, 0 to 1.
 */
export function effectiveWeight(params: EffectiveWeightParams): number {
  const { alpha, model, index } = params
  const mask = (alpha[index] ?? 0) / 255
  const layer = (model.data[index * 4 + 3] ?? 255) / 255

  return mask * layer
}

/**
 * Colour-fitted model in the core, original outside. Band pixels start on
 * the linear mix and each band blend overwrites them.
 */
interface BoundsParams {
  alpha: Uint8Array
  width: number
  height: number
}

interface MixParams {
  source: RgbaPixels
  model: RgbaPixels
  out: Buffer
  index: number
  mask: number
}

function alphaBounds(params: BoundsParams): PixelBounds | null {
  const { alpha, width, height } = params
  let left = width
  let top = height
  let right = -1
  let bottom = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((alpha[y * width + x] ?? 0) === 0) {
        continue
      }

      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }

  if (right < 0) {
    return null
  }

  return { left, top, right, bottom }
}

function mixBandPixel(params: MixParams): void {
  const { source, model, out, index, mask } = params
  const offset = index * 4
  const layer = model.data[offset + 3] ?? 255

  if (layer === 0) {
    return
  }

  const weight = (mask / 255) * (layer / 255)

  for (let channel = 0; channel < 3; channel += 1) {
    const sourceValue = source.data[offset + channel] ?? 0
    const modelValue = model.data[offset + channel] ?? 0

    out[offset + channel] = clamp(
      Math.round(sourceValue + (modelValue - sourceValue) * weight),
      0,
      255,
    )
  }
}

/**
 * Colour-fitted model in the core, original outside. Band pixels start on
 * the linear mix and each band blend overwrites them.
 */
export function directComposite(params: BandBlendParams): Buffer {
  const { source, model, alpha } = params
  const { width, height } = source
  const out = Buffer.from(source.data)
  const bounds = alphaBounds({ alpha, width, height })

  if (isNil(bounds)) {
    return out
  }

  for (let y = bounds.top; y <= bounds.bottom; y += 1) {
    for (let x = bounds.left; x <= bounds.right; x += 1) {
      const index = y * width + x
      const mask = alpha[index] ?? 0

      if (mask === 0) {
        continue
      }

      mixBandPixel({ source, model, out, index, mask })
    }
  }

  return out
}

export function cropPixels(params: CropPixelsParams): RgbaPixels {
  const { pixels, rect } = params
  const width = rect.right - rect.left
  const height = rect.bottom - rect.top
  const data = Buffer.alloc(width * height * 4)

  for (let y = 0; y < height; y += 1) {
    const from = ((rect.top + y) * pixels.width + rect.left) * 4

    pixels.data.copy(data, y * width * 4, from, from + width * 4)
  }

  return { data, width, height }
}

/**
 * Unknown pixels of the Poisson solve: geometric band pixels the model covers.
 */
export function collectBandPixels(params: CollectBandPixelsParams): BandPixel[] {
  const { geometric, model, width, bounds } = params
  const pixels: BandPixel[] = []

  for (let y = bounds.top; y <= bounds.bottom; y += 1) {
    for (let x = bounds.left; x <= bounds.right; x += 1) {
      const index = y * width + x

      if (!isBandValue(geometric[index] ?? 0) || (model.data[index * 4 + 3] ?? 255) === 0) {
        continue
      }

      pixels.push({ offset: index * 4, x, y })
    }
  }

  return pixels
}

export function solveIsEmpty(pixels: readonly BandPixel[]): boolean {
  return isNil(pixels[0])
}
