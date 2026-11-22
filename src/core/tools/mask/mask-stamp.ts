import { clamp, isNil } from 'lodash-es'

import {
  MASK_BRUSH_MAX_RADIUS_PX,
  MASK_BRUSH_MIN_RADIUS_PX,
  MASK_STAMP_CACHE_LIMIT,
} from '../../constants'
import type { MaskBuffer } from './mask-ops'
import { clipMaskRect, type MaskRect } from './mask-region'

const HARDNESS_LEVELS = 1000

export interface MaskStamp {
  radius: number
  side: number
  alpha: Uint8Array
}

interface MaskStampParams {
  radius: number
  hardness: number
}

export interface ApplyStampParams extends MaskBuffer {
  stamp: MaskStamp
  x: number
  y: number
  isErase: boolean
}

const STAMPS = new Map<string, MaskStamp>()

function stampRadius(radius: number): number {
  if (!Number.isFinite(radius)) {
    return MASK_BRUSH_MIN_RADIUS_PX
  }

  return Math.round(clamp(radius, MASK_BRUSH_MIN_RADIUS_PX, MASK_BRUSH_MAX_RADIUS_PX))
}

interface AlphaAtParams {
  distance: number
  radius: number
  hardness: number
}

export function maskStampAlpha(params: AlphaAtParams): number {
  const { distance, radius, hardness } = params

  if (distance >= radius) {
    return 0
  }

  const solid = radius * hardness

  if (distance <= solid) {
    return 255
  }

  return Math.round(((radius - distance) / (radius - solid)) * 255)
}

function buildStamp(params: MaskStampParams): MaskStamp {
  const { radius, hardness } = params
  const side = radius * 2 + 1
  const alpha = new Uint8Array(side * side)

  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      alpha[y * side + x] = maskStampAlpha({
        distance: Math.hypot(x - radius, y - radius),
        radius,
        hardness,
      })
    }
  }

  return { radius, side, alpha }
}

function remember(key: string, stamp: MaskStamp): MaskStamp {
  STAMPS.delete(key)
  STAMPS.set(key, stamp)

  while (STAMPS.size > MASK_STAMP_CACHE_LIMIT) {
    const oldest = STAMPS.keys().next().value

    if (isNil(oldest)) {
      break
    }

    STAMPS.delete(oldest)
  }

  return stamp
}

/**
 * Returns the cached alpha ramp for one radius and hardness pair.
 * Hardness is quantized to a thousandth so the cache stays bounded.
 */
export function getMaskStamp(params: MaskStampParams): MaskStamp {
  const radius = stampRadius(params.radius)
  const level = Math.round(clamp(params.hardness, 0, 1) * HARDNESS_LEVELS)
  const key = `${String(radius)}:${String(level)}`
  const cached = STAMPS.get(key)

  if (!isNil(cached)) {
    return cached
  }

  return remember(key, buildStamp({ radius, hardness: level / HARDNESS_LEVELS }))
}

export function maskStampCacheSize(): number {
  return STAMPS.size
}

export function clearMaskStampCache(): void {
  STAMPS.clear()
}

/**
 * Blits one stamp into a full-resolution mask and returns the touched rect.
 * Paint keeps the highest value, erase scales the current value down.
 */
export function applyMaskStamp(params: ApplyStampParams): MaskRect | null {
  const { mask, width, height, stamp, isErase } = params
  const left = Math.round(params.x - stamp.radius)
  const top = Math.round(params.y - stamp.radius)

  const rect = clipMaskRect(
    { x: left, y: top, width: stamp.side, height: stamp.side },
    { width, height },
  )

  if (isNil(rect)) {
    return null
  }

  const offsetX = rect.x - left
  const offsetY = rect.y - top

  for (let row = 0; row < rect.height; row += 1) {
    const stampRow = (offsetY + row) * stamp.side + offsetX
    const maskRow = (rect.y + row) * width + rect.x

    for (let column = 0; column < rect.width; column += 1) {
      const alpha = stamp.alpha[stampRow + column] ?? 0

      if (alpha === 0) {
        continue
      }

      const index = maskRow + column
      const current = mask[index] ?? 0

      if (isErase) {
        mask[index] = Math.round((current * (255 - alpha)) / 255)

        continue
      }

      mask[index] = Math.round(current + ((255 - current) * alpha) / 255)
    }
  }

  return rect
}
