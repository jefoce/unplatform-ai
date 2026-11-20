import { clamp } from 'lodash-es'

import { MASK_BRUSH_MAX_RADIUS_PX, MASK_BRUSH_MIN_RADIUS_PX } from '../../constants'
import { assertMaskSize, hardnessFalloff, type MaskBuffer } from './mask-ops'

export interface MaskPoint {
  x: number
  y: number
}

export interface MaskStrokeParams extends MaskBuffer {
  points: readonly MaskPoint[]
  radius: number
  hardness: number
  isErase: boolean
}

interface CoverageParams {
  distance: number
  radius: number
  falloff: number
}

interface DotParams extends MaskBuffer {
  x: number
  y: number
  radius: number
  falloff: number
  isErase: boolean
}

interface SegmentParams extends MaskBuffer {
  from: MaskPoint
  to: MaskPoint
  radius: number
  falloff: number
  isErase: boolean
}

function brushRadius(radius: number): number {
  if (!Number.isFinite(radius)) {
    return MASK_BRUSH_MIN_RADIUS_PX
  }

  return clamp(radius, MASK_BRUSH_MIN_RADIUS_PX, MASK_BRUSH_MAX_RADIUS_PX)
}

function coverageAt(params: CoverageParams): number {
  const { distance, radius, falloff } = params

  if (distance >= radius) {
    return 0
  }

  const solid = radius * (1 - falloff)

  if (distance <= solid) {
    return 1
  }

  return (radius - distance) / (radius - solid)
}

function paintDot(params: DotParams): void {
  const { mask, width, height, x, y, radius, falloff, isErase } = params
  const minX = Math.max(0, Math.floor(x - radius))
  const maxX = Math.min(width - 1, Math.ceil(x + radius))
  const minY = Math.max(0, Math.floor(y - radius))
  const maxY = Math.min(height - 1, Math.ceil(y + radius))

  for (let pixelY = minY; pixelY <= maxY; pixelY += 1) {
    for (let pixelX = minX; pixelX <= maxX; pixelX += 1) {
      const distance = Math.hypot(pixelX - x, pixelY - y)
      const coverage = coverageAt({ distance, radius, falloff })

      if (coverage <= 0) {
        continue
      }

      const index = pixelY * width + pixelX
      const current = mask[index] ?? 0

      if (isErase) {
        mask[index] = Math.round(current * (1 - coverage))
      } else {
        mask[index] = Math.round(current + (255 - current) * coverage)
      }
    }
  }
}

function paintSegment(params: SegmentParams): void {
  const { from, to, radius } = params
  const distance = Math.hypot(to.x - from.x, to.y - from.y)
  const step = Math.max(0.5, radius * 0.25)
  const count = Math.max(1, Math.ceil(distance / step))

  for (let index = 0; index <= count; index += 1) {
    const progress = index / count

    paintDot({
      ...params,
      x: from.x + (to.x - from.x) * progress,
      y: from.y + (to.y - from.y) * progress,
    })
  }
}

/**
 * Paints or erases a brush path into a copy of the mask.
 * Samples every fraction of the radius so fast drags leave no gaps.
 */
export function strokeMask(params: MaskStrokeParams): Uint8Array {
  assertMaskSize(params)

  const { mask, width, height, points, isErase } = params
  const output = new Uint8Array(mask)
  const first = points[0]

  if (!first) {
    return output
  }

  const radius = brushRadius(params.radius)
  const falloff = hardnessFalloff(params.hardness)

  paintDot({ mask: output, width, height, x: first.x, y: first.y, radius, falloff, isErase })

  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1]
    const to = points[index]

    if (!from || !to) {
      continue
    }

    paintSegment({ mask: output, width, height, from, to, radius, falloff, isErase })
  }

  return output
}
