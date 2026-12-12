import 'server-only'

import { SMOOTH_MOTION_SCENE_CUT_LEVELS } from '@/core/constants'
import { type SmoothMotionMode } from '@/core/tools/smooth-motion'
import { smoothModeRules } from '@/core/tools/smooth-motion-rules'

export interface TimestepParams {
  mode: SmoothMotionMode
}

export interface ThrowSceneParams {
  first: Uint8Array
  second: Uint8Array
}

/**
 * In-between positions inside one pair.
 * 2x and slow ask for the middle, 4x asks for three points.
 */
export function timestepsFor(params: TimestepParams): number[] {
  if (params.mode === '4x') {
    return [0.25, 0.5, 0.75]
  }

  return [0.5]
}

/**
 * Output frame count, one per source frame plus one per in-between.
 */
export function outputFrameCount(params: FrameCountParams): number {
  const { frameCount, mode } = params

  return frameCount * smoothModeRules(mode).factor
}

export interface FrameCountParams {
  frameCount: number
  mode: SmoothMotionMode
}

/**
 * True when two 64 px gray thumbnails differ enough to read as a cut.
 * The first frame repeats across the cut instead of a blend.
 */
export function isSceneCut(params: ThrowSceneParams): boolean {
  const { first, second } = params
  const length = Math.min(first.length, second.length)

  if (length === 0) {
    return false
  }

  let total = 0

  for (let index = 0; index < length; index += 1) {
    total += Math.abs((first[index] ?? 0) - (second[index] ?? 0))
  }

  return total / length > SMOOTH_MOTION_SCENE_CUT_LEVELS
}
