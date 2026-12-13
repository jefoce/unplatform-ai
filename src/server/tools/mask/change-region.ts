import 'server-only'

import { maskHasContent } from '@/core/tools/mask/masks'

import { growRegion } from './change-grow'
import { ringThresholds, scorePlane } from './change-score'
import type { RgbaPixels } from './pixels'

export interface ChangeRegionParams {
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array
  isFullFrame: boolean
}

/**
 * Hard region the composite writes: the painted areas grown into the content
 * the model actually drew, in both full-frame and placed-box mode.
 *
 * The score blends Lab distance with the difference of the Sobel gradient
 * magnitude on L, the thresholds come from the image's own noise in the
 * unchanged ring, and the growth is a hysteresis inside the area's band and
 * the model's coverage.
 */
export function changeRegion(params: ChangeRegionParams): Uint8Array {
  const { source, model, area, isFullFrame } = params
  const { width, height } = source

  if (!maskHasContent(area)) {
    return new Uint8Array(area.length)
  }

  const score = scorePlane({ source, model })
  const { low, high } = ringThresholds({ score, area, width, height })

  return growRegion({ score, area, model, isFullFrame, low, high, width, height })
}
