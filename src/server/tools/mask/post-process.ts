import 'server-only'

import { clamp } from 'lodash-es'

import { MASK_FEATHER_MAX_PX } from '@/core/constants'
import { featherMask } from '@/core/tools/mask/mask-ops'

import { changeRegion } from './change-region'
import type { RgbaPixels } from './pixels'

const FINAL_FEATHER_RATIO = 0.02
const FINAL_FEATHER_MIN_RATIO = 0.01
const FINAL_FEATHER_MIN_PX = 8

export interface FinalMaskParams {
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array

  /**
   * Whether the model covers the whole frame. A layer placed into the area
   * box cannot show a change that crosses the area edge.
   */
  isFullFrame: boolean
}

/**
 * Feather width for the final composite edge: two percent of the short side,
 * never below eight pixels or one percent.
 */
export function finalFeatherPx(width: number, height: number): number {
  const shortSide = Math.min(width, height)
  const ratio = Math.round(shortSide * FINAL_FEATHER_RATIO)
  const floor = Math.max(FINAL_FEATHER_MIN_PX, Math.ceil(shortSide * FINAL_FEATHER_MIN_RATIO))

  return clamp(Math.max(floor, ratio), 0, MASK_FEATHER_MAX_PX)
}

/**
 * Area plus the change blobs touching it, feathered for the final paste.
 * The feather fades to zero at the hard edge so the model ramps inward there
 * instead of ending on a half-alpha step, and nothing writes past the region.
 */
export function buildFinalMask(params: FinalMaskParams): Uint8Array {
  const { source, model, area, isFullFrame } = params
  const { width, height } = source
  const region = changeRegion({ source, model, area, isFullFrame })

  const feathered = featherMask({
    mask: region,
    width,
    height,
    px: finalFeatherPx(width, height),
  })

  // A blurred flat edge sits at half value on the boundary. Two times that
  // minus full moves the crossing to zero, so the ramp lives inside only.
  for (let index = 0; index < feathered.length; index += 1) {
    feathered[index] = clamp((feathered[index] ?? 0) * 2 - 255, 0, 255)
  }

  return feathered
}
