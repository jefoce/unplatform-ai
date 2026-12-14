import { isNil } from 'lodash-es'
import type { CSSProperties } from 'react'

import type { MaskAreaRect } from '@/core/mask/areas'

export const MASK_AREA_PILL_OFFSET = 8

export const MASK_AREA_PILL_CLASSES = 'pointer-events-auto absolute z-20'

/**
 * Positions the pill with its bottom-right corner 8 px above-left of a point.
 */
export function maskAreaPillStyle(position: MaskAreaRect): CSSProperties {
  return {
    left: `${String(position.x * 100)}%`,
    top: `${String(position.y * 100)}%`,
    transform: 'translate(-100%, -100%)',
    paddingRight: MASK_AREA_PILL_OFFSET,
    paddingBottom: MASK_AREA_PILL_OFFSET,
  }
}

interface RectPillStyleParams {
  bounds: MaskAreaRect
  rect: MaskAreaRect
}

/**
 * Pill style inside a rect box, anchored at its own mask bounds.
 */
export function rectMaskAreaPillStyle(params: RectPillStyleParams): CSSProperties {
  const { bounds, rect } = params
  const width = Math.max(rect.w, 0.0001)
  const height = Math.max(rect.h, 0.0001)

  return maskAreaPillStyle({
    x: (bounds.x - rect.x) / width,
    y: (bounds.y - rect.y) / height,
    w: bounds.w / width,
    h: bounds.h / height,
  })
}

interface DragBoundsParams {
  bounds: MaskAreaRect
  from: MaskAreaRect | null
  to: MaskAreaRect | null
}

/**
 * Moves mask bounds along with a live drag of the shape box.
 */
export function dragPillBounds(params: DragBoundsParams): MaskAreaRect {
  const { bounds, from, to } = params

  if (isNil(from) || isNil(to)) {
    return bounds
  }

  const scaleX = to.w / Math.max(from.w, 0.0001)
  const scaleY = to.h / Math.max(from.h, 0.0001)

  return {
    x: to.x + (bounds.x - from.x) * scaleX,
    y: to.y + (bounds.y - from.y) * scaleY,
    w: bounds.w * scaleX,
    h: bounds.h * scaleY,
  }
}
