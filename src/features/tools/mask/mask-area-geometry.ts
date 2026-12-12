import { isNil } from 'lodash-es'

import type { MaskAreaRect } from '@/core/mask/areas'

export const MASK_AREA_HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const

export type MaskAreaHandle = (typeof MASK_AREA_HANDLES)[number]

const HANDLE_ANCHORS = {
  nw: { x: 0, y: 0 },
  n: { x: 0.5, y: 0 },
  ne: { x: 1, y: 0 },
  e: { x: 1, y: 0.5 },
  se: { x: 1, y: 1 },
  s: { x: 0.5, y: 1 },
  sw: { x: 0, y: 1 },
  w: { x: 0, y: 0.5 },
} satisfies Record<MaskAreaHandle, MaskPoint>

/**
 * Fraction from the top-left corner where a resize handle sits.
 */
export function handleAnchorOf(handle: MaskAreaHandle): MaskPoint {
  return HANDLE_ANCHORS[handle]
}

export function clampRect(rect: MaskAreaRect): MaskAreaRect {
  const w = Math.min(1, Math.max(0.01, rect.w))
  const h = Math.min(1, Math.max(0.01, rect.h))
  const x = Math.min(1 - w, Math.max(0, rect.x))
  const y = Math.min(1 - h, Math.max(0, rect.y))

  return { x, y, w, h }
}

/**
 * Rect area for a drop, width a quarter of the image and the ref aspect kept.
 */
export interface DropRectParams {
  imageWidth: number
  imageHeight: number
  refWidth: number
  refHeight: number
  fx: number
  fy: number
}

export function dropRect(params: DropRectParams): MaskAreaRect {
  const { imageWidth, imageHeight, refWidth, refHeight, fx, fy } = params
  const w = 0.25
  const h = 0.25 * (refHeight / refWidth) * (imageWidth / imageHeight)

  return clampRect({ x: fx - w / 2, y: fy - h / 2, w, h })
}

export interface RectMaskParams {
  rect: MaskAreaRect
  width: number
  height: number
}

export function rectMask(params: RectMaskParams): Uint8Array {
  const { rect, width, height } = params
  const mask = new Uint8Array(width * height)
  const x0 = Math.max(0, Math.floor(rect.x * width))
  const y0 = Math.max(0, Math.floor(rect.y * height))
  const x1 = Math.min(width, Math.ceil((rect.x + rect.w) * width))
  const y1 = Math.min(height, Math.ceil((rect.y + rect.h) * height))

  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      mask[y * width + x] = 255
    }
  }

  return mask
}

export interface TransformMaskRectParams {
  mask: Uint8Array
  width: number
  height: number
  from: MaskAreaRect
  to: MaskAreaRect
}

/**
 * Moves mask content with a ref box, so a resize keeps the painted strokes.
 */
export function transformMaskRect(params: TransformMaskRectParams): Uint8Array {
  const { mask, width, height, from, to } = params
  const out = new Uint8Array(width * height)
  const x0 = Math.max(0, Math.floor(to.x * width))
  const y0 = Math.max(0, Math.floor(to.y * height))
  const x1 = Math.min(width, Math.ceil((to.x + to.w) * width))
  const y1 = Math.min(height, Math.ceil((to.y + to.h) * height))

  for (let y = y0; y < y1; y += 1) {
    const v = (y + 0.5) / height
    const sourceY = Math.floor(from.y * height + ((v - to.y) / to.h) * from.h * height)

    if (sourceY < 0 || sourceY >= height) {
      continue
    }

    for (let x = x0; x < x1; x += 1) {
      const u = (x + 0.5) / width
      const sourceX = Math.floor(from.x * width + ((u - to.x) / to.w) * from.w * width)

      if (sourceX < 0 || sourceX >= width) {
        continue
      }

      out[y * width + x] = mask[sourceY * width + sourceX] ?? 0
    }
  }

  return out
}

export interface MaskSizeParams {
  mask: Uint8Array
  width: number
  height: number
}

export function maskBoundingRect(params: MaskSizeParams): MaskAreaRect | null {
  const { mask, width, height } = params
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((mask[y * width + x] ?? 0) <= 127) {
        continue
      }

      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }

  if (maxX < minX || maxY < minY) {
    return null
  }

  return {
    x: minX / width,
    y: minY / height,
    w: (maxX - minX + 1) / width,
    h: (maxY - minY + 1) / height,
  }
}

/**
 * Mean point of the selected pixels, the brush badge anchor.
 */
export interface MaskPoint {
  x: number
  y: number
}

export interface MaskBoundsOfParams {
  mask: Uint8Array | null
  rect: MaskAreaRect | null
  width: number
  height: number
}

/**
 * Painted bounds of a layer, its stored rect when no mask is loaded.
 */
export function maskBoundsOf(params: MaskBoundsOfParams): MaskAreaRect | null {
  const { mask, rect, width, height } = params

  if (isNil(mask) || width <= 0 || height <= 0) {
    return rect
  }

  return maskBoundingRect({ mask, width, height }) ?? rect
}

export function maskCentroid(params: MaskSizeParams): MaskPoint | null {
  const { mask, width, height } = params
  let sumX = 0
  let sumY = 0
  let count = 0

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((mask[y * width + x] ?? 0) <= 127) {
        continue
      }

      sumX += x
      sumY += y
      count += 1
    }
  }

  if (count === 0) {
    return null
  }

  return { x: sumX / count, y: sumY / count }
}

/**
 * True when a fraction point sits inside the rect.
 */
export interface InsideRectParams {
  rect: MaskAreaRect
  fractionX: number
  fractionY: number
}

export function isInsideRect(params: InsideRectParams): boolean {
  const { rect, fractionX, fractionY } = params

  return (
    fractionX >= rect.x &&
    fractionX <= rect.x + rect.w &&
    fractionY >= rect.y &&
    fractionY <= rect.y + rect.h
  )
}

interface MaskPaintAtParams {
  mask: Uint8Array
  width: number
  height: number
  fractionX: number
  fractionY: number
}

/**
 * True when a fraction point paints the mask.
 */
export function maskPaintsAt(params: MaskPaintAtParams): boolean {
  const { mask, width, height, fractionX, fractionY } = params
  const x = Math.floor(fractionX * width)
  const y = Math.floor(fractionY * height)

  return (mask[y * width + x] ?? 0) > 0
}
