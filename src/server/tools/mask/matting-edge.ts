import 'server-only'

import { clamp } from 'lodash-es'

import type { RgbaPixels } from './pixels'

/**
 * Bounds of the pixels with non-zero alpha, in output pixels.
 */
export interface CropBox {
  left: number
  top: number
  width: number
  height: number
}

export interface MaskMattingEdgeParams {
  pixels: RgbaPixels
  box: CropBox
  bandPx: number
}

export interface MaskMattingEdgeResult {
  alpha: Float32Array
  modelId: string
}

export type MaskMattingEdge = (params: MaskMattingEdgeParams) => Promise<MaskMattingEdgeResult>

export interface CombineMattingBandParams {
  geometric: Uint8Array
  matting: ArrayLike<number>
  width: number
  height: number
}

function isBandPixel(value: number): boolean {
  return value > 0 && value < 255
}

/**
 * Replaces the geometric feather with the matting alpha inside the transition
 * band only. The opaque core and the clear outside stay untouched, so the edge
 * follows the edited object without leaving the feather band. A malformed or
 * empty matting mask leaves the geometric alpha unchanged.
 */
export function combineMattingBand(params: CombineMattingBandParams): Uint8Array {
  const { geometric, matting, width, height } = params
  const out = new Uint8Array(geometric)
  const size = width * height

  const hasSize = width > 0 && height > 0 && geometric.length === size && matting.length === size

  if (!hasSize) {
    return out
  }

  for (let index = 0; index < size; index += 1) {
    const alpha = matting[index] ?? Number.NaN

    if (isBandPixel(geometric[index] ?? 0) && Number.isFinite(alpha)) {
      out[index] = Math.round(clamp(alpha, 0, 1) * 255)
    }
  }

  return out
}

export interface AlphaSupportBoxParams {
  alpha: Uint8Array
  width: number
  height: number
}

/**
 * Pixel bounds of the non-zero alpha, or an empty box when nothing is set.
 */
export function alphaSupportBox(params: AlphaSupportBoxParams): CropBox {
  const { alpha, width, height } = params
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((alpha[y * width + x] ?? 0) === 0) {
        continue
      }

      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }

  if (maxX < 0) {
    return { left: 0, top: 0, width: 0, height: 0 }
  }

  return { left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
}

/**
 * True when the geometric alpha has any pixel between clear and opaque.
 */
export function hasFeatherBand(params: AlphaSupportBoxParams): boolean {
  const { alpha, width, height } = params
  const size = Math.min(alpha.length, width * height)

  for (let index = 0; index < size; index += 1) {
    const value = alpha[index] ?? 0

    if (value > 0 && value < 255) {
      return true
    }
  }

  return false
}
