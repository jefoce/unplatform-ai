import 'server-only'

import { clamp } from 'lodash-es'

import { MASK_FEATHER_MAX_PX } from '@/core/constants'

const FINAL_FEATHER_RATIO = 0.02
const FINAL_FEATHER_MIN_RATIO = 0.01
const FINAL_FEATHER_MIN_PX = 8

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
