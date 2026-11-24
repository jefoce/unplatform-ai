import 'server-only'

import { clamp, isNil } from 'lodash-es'

import { maskBounds, maskHasContent } from '@/core/tools/mask/masks'

/**
 * Minimum crop side, so a small stroke still reaches the model at full resolution.
 */
const CLEAN_UP_MIN_CROP_SIDE = 512

/**
 * Margin around the painted box, in multiples of its longest side.
 */
const CLEAN_UP_CROP_MARGIN = 1.6

export interface RawImage {
  data: Buffer
  width: number
  height: number
}

interface CleanUpBbox {
  left: number
  top: number
  width: number
  height: number
}

export interface CleanUpCrop {
  left: number
  top: number
  width: number
  height: number
  squareSide: number
  offsetX: number
  offsetY: number
  isPadded: boolean
}

interface BboxParams {
  mask: Uint8Array
  width: number
  height: number
}

/**
 * Integer box around the painted pixels, or null for an empty mask.
 */
export function cleanUpBbox(params: BboxParams): CleanUpBbox | null {
  const { mask, width, height } = params

  if (!maskHasContent(mask)) {
    return null
  }

  const rect = maskBounds({ mask, width, height })

  if (isNil(rect)) {
    return null
  }

  const left = Math.round(rect.x * width)
  const top = Math.round(rect.y * height)
  const right = Math.round((rect.x + rect.w) * width)
  const bottom = Math.round((rect.y + rect.h) * height)

  return { left, top, width: right - left, height: bottom - top }
}

interface CropParams {
  imageWidth: number
  imageHeight: number
  bbox: CleanUpBbox
}

/**
 * Square crop centered on the painted box. Near an edge it shifts inward
 * instead of shrinking. A side larger than the short image side uses the
 * full image, padded to a square.
 */
export function cleanUpCrop(params: CropParams): CleanUpCrop {
  const { imageWidth, imageHeight, bbox } = params
  const longest = Math.max(bbox.width, bbox.height)
  const side = Math.max(CLEAN_UP_MIN_CROP_SIDE, Math.round(longest * CLEAN_UP_CROP_MARGIN))
  const shorter = Math.min(imageWidth, imageHeight)

  if (side > shorter) {
    const squareSide = Math.max(imageWidth, imageHeight)

    return {
      left: 0,
      top: 0,
      width: imageWidth,
      height: imageHeight,
      squareSide,
      offsetX: Math.floor((squareSide - imageWidth) / 2),
      offsetY: Math.floor((squareSide - imageHeight) / 2),
      isPadded: true,
    }
  }

  const centerX = bbox.left + bbox.width / 2
  const centerY = bbox.top + bbox.height / 2
  const left = clamp(Math.round(centerX - side / 2), 0, imageWidth - side)
  const top = clamp(Math.round(centerY - side / 2), 0, imageHeight - side)

  return {
    left,
    top,
    width: side,
    height: side,
    squareSide: side,
    offsetX: 0,
    offsetY: 0,
    isPadded: false,
  }
}

interface CropSquareParams {
  source: RawImage
  crop: CleanUpCrop
}

/**
 * Crops the square region, replicating the edge pixels into any padding.
 */
export function cropSquare(params: CropSquareParams): Uint8ClampedArray {
  const { source, crop } = params
  const side = crop.squareSide
  const out = new Uint8ClampedArray(side * side * 3)

  for (let y = 0; y < side; y += 1) {
    const sy = crop.top + clamp(y - crop.offsetY, 0, crop.height - 1)

    for (let x = 0; x < side; x += 1) {
      const sx = crop.left + clamp(x - crop.offsetX, 0, crop.width - 1)
      const sourceOffset = (sy * source.width + sx) * 4
      const targetOffset = (y * side + x) * 3

      out[targetOffset] = source.data[sourceOffset] ?? 0
      out[targetOffset + 1] = source.data[sourceOffset + 1] ?? 0
      out[targetOffset + 2] = source.data[sourceOffset + 2] ?? 0
    }
  }

  return out
}

interface CropMaskParams {
  mask: Uint8Array
  imageWidth: number
  crop: CleanUpCrop
}

/**
 * Crops the mask into the square, leaving padding at zero.
 */
export function cropMaskSquare(params: CropMaskParams): Uint8Array {
  const { mask, imageWidth, crop } = params
  const side = crop.squareSide
  const out = new Uint8Array(side * side)

  for (let y = 0; y < crop.height; y += 1) {
    for (let x = 0; x < crop.width; x += 1) {
      const sourceIndex = (crop.top + y) * imageWidth + crop.left + x
      const targetIndex = (y + crop.offsetY) * side + x + crop.offsetX

      out[targetIndex] = mask[sourceIndex] ?? 0
    }
  }

  return out
}
