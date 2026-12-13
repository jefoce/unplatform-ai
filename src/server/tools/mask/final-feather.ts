import 'server-only'

import { clamp } from 'lodash-es'

const FINAL_FEATHER_RATIO = 0.01
const FINAL_FEATHER_MIN_PX = 3
const FINAL_FEATHER_MAX_PX = 12

/**
 * Feather width for the final composite edge: one percent of the short side,
 * never below three pixels or above twelve.
 */
export function finalFeatherPx(width: number, height: number): number {
  const shortSide = Math.min(width, height)
  const ratio = Math.round(shortSide * FINAL_FEATHER_RATIO)

  return clamp(Math.max(FINAL_FEATHER_MIN_PX, ratio), 0, FINAL_FEATHER_MAX_PX)
}
