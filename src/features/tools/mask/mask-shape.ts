import { clamp } from 'lodash-es'

import type { MaskPoint } from '@/core/tools/mask/mask-stroke'

export type MaskShapeKind = 'circle' | 'rectangle'

export interface MaskShapeBox {
  x: number
  y: number
  width: number
  height: number
}

export interface MaskShapePreview {
  kind: MaskShapeKind
  box: MaskShapeBox
}

interface ShapeBoxParams {
  start: MaskPoint
  last: MaskPoint
  isShift: boolean
  isAlt: boolean
}

/**
 * Turns a drag between two image points into a shape box.
 * Shift forces a circle or square, Alt grows from the start point.
 */
export function shapeBox(params: ShapeBoxParams): MaskShapeBox {
  const { start, last, isShift, isAlt } = params
  let halfWidth = Math.abs(last.x - start.x) / 2
  let halfHeight = Math.abs(last.y - start.y) / 2

  if (isShift) {
    const half = Math.max(halfWidth, halfHeight)

    halfWidth = half
    halfHeight = half
  }

  if (isAlt) {
    return {
      x: start.x - halfWidth,
      y: start.y - halfHeight,
      width: halfWidth * 2,
      height: halfHeight * 2,
    }
  }

  return {
    x: Math.min(start.x, last.x),
    y: Math.min(start.y, last.y),
    width: halfWidth * 2,
    height: halfHeight * 2,
  }
}

export interface ShapeClickBoxParams {
  point: MaskPoint
  radius: number
}

/**
 * Circle or square with the brush footprint, centred on a click point.
 */
export function shapeClickBox(params: ShapeClickBoxParams): MaskShapeBox {
  const { point, radius } = params
  const diameter = Math.max(2, radius * 2)

  return {
    x: point.x - diameter / 2,
    y: point.y - diameter / 2,
    width: diameter,
    height: diameter,
  }
}

interface RasterizeShapeParams {
  mask: Uint8Array
  width: number
  height: number
  kind: MaskShapeKind
  box: MaskShapeBox
  hardness: number
}

function coverage(distance: number, soft: number): number {
  if (soft <= 0) {
    if (distance > 0) {
      return 1
    }

    return 0
  }

  return clamp(distance / soft, 0, 1)
}

/**
 * Adds one filled circle or rectangle to the mask with a feathered edge.
 */
export function rasterizeShape(params: RasterizeShapeParams): Uint8Array {
  const { mask, width, height, kind, box, hardness } = params
  const next = new Uint8Array(mask)
  const x0 = Math.max(0, Math.floor(box.x))
  const y0 = Math.max(0, Math.floor(box.y))
  const x1 = Math.min(width, Math.ceil(box.x + box.width))
  const y1 = Math.min(height, Math.ceil(box.y + box.height))
  const softPx = (1 - hardness) * (Math.min(box.width, box.height) / 2)
  const centerX = box.x + box.width / 2
  const centerY = box.y + box.height / 2
  const radiusX = Math.max(1, box.width / 2)
  const radiusY = Math.max(1, box.height / 2)

  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const pixelX = x + 0.5
      const pixelY = y + 0.5
      let distance = 0

      if (kind === 'rectangle') {
        distance = Math.min(
          pixelX - box.x,
          box.x + box.width - pixelX,
          pixelY - box.y,
          box.y + box.height - pixelY,
        )
      } else {
        const ratio = Math.sqrt(
          ((pixelX - centerX) / radiusX) ** 2 + ((pixelY - centerY) / radiusY) ** 2,
        )

        distance = (1 - ratio) * Math.min(radiusX, radiusY)
      }

      const alpha = Math.round(coverage(distance, softPx) * 255)
      const index = y * width + x

      if (alpha > (next[index] ?? 0)) {
        next[index] = alpha
      }
    }
  }

  return next
}
