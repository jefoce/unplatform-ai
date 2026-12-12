import 'server-only'

import { clamp } from 'lodash-es'

import type { DepthMode } from '@/core/models/model-constants'

import { type DepthRange, normalizeDepthRange, orientDepth } from '../blur-background/engine'

interface DepthBytesParams {
  data: Float32Array
  depthMode: DepthMode
  range: DepthRange
  isNearDark: boolean
}

/**
 * Adds one frame to a finite depth range.
 */
export function extendDepthRange(range: DepthRange, data: Float32Array): DepthRange {
  let { min, max } = range

  for (const value of data) {
    if (!Number.isFinite(value)) {
      continue
    }

    min = Math.min(min, value)
    max = Math.max(max, value)
  }

  return { min, max }
}

/**
 * Finite depth range across every frame of one clip.
 */
export function depthRangeOf(frames: readonly Float32Array[]): DepthRange {
  let range: DepthRange = { min: Infinity, max: -Infinity }

  for (const frame of frames) {
    range = extendDepthRange(range, frame)
  }

  if (range.min === Infinity) {
    return { min: 0, max: 0 }
  }

  return range
}

/**
 * One depth map as 8-bit grayscale, near bright unless inverted.
 * The shared range keeps the whole clip stable instead of per frame.
 */
export function depthBytesOf(params: DepthBytesParams): Uint8Array {
  const { data, depthMode, range, isNearDark } = params
  const oriented = orientDepth(normalizeDepthRange(data, range), depthMode)
  const out = new Uint8Array(oriented.length)

  for (const [index, value] of oriented.entries()) {
    const nearValue = isNearDark ? 1 - value : value

    out[index] = Math.round(clamp(nearValue, 0, 1) * 255)
  }

  return out
}
