import 'server-only'

import { maskHasContent } from '@/core/tools/mask/masks'

import { growRegionDebug } from './change-grow'
import { ringThresholds, scorePlane } from './change-score'
import { dilateMask } from './dilate'
import type { RgbaPixels } from './pixels'
import { changeBandPx, safeMarginPx } from './safe-margin'

export interface ChangeRegionParams {
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array
  isFullFrame: boolean
}

export interface ChangeAnalysis {
  region: Uint8Array
  marginPx: number
  grownPx: number
  fallbacks: number
  hasOuterChange: boolean
}

interface MarginChangeParams {
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array
  width: number
  height: number
  marginPx: number
}

/**
 * Whether the model really redrew the margin ring just outside the area. A
 * colour difference counts, while the soft edge of a confined change does not.
 */
function marginHasChange(params: MarginChangeParams): boolean {
  const { source, model, area, width, height, marginPx } = params

  if (marginPx <= 0) {
    return false
  }

  const outer = dilateMask({ mask: area, width, height, radius: marginPx })

  for (const [index, value] of outer.entries()) {
    if (value === 0 || (area[index] ?? 0) !== 0) {
      continue
    }

    const offset = index * 4

    for (let channel = 0; channel < 3; channel += 1) {
      const difference = Math.abs(
        (model.data[offset + channel] ?? 0) - (source.data[offset + channel] ?? 0),
      )

      if (difference > 1) {
        return true
      }
    }
  }

  return false
}

/**
 * Hard region the composite writes plus the facts the feather needs: the safe
 * margin width and whether the model drew past the area.
 */
export function changeAnalysis(params: ChangeRegionParams): ChangeAnalysis {
  const { source, model, area, isFullFrame } = params
  const { width, height } = source

  if (!maskHasContent(area)) {
    return {
      region: new Uint8Array(area.length),
      marginPx: 0,
      grownPx: 0,
      fallbacks: 0,
      hasOuterChange: false,
    }
  }

  const score = scorePlane({ source, model })
  const { low, high } = ringThresholds({ score, area, width, height })
  const marginPx = safeMarginPx({ area, width, height })
  const hasOuterChange = marginHasChange({ source, model, area, width, height, marginPx })
  const grown = growRegionDebug({ score, area, model, isFullFrame, low, high, width, height })

  return {
    region: grown.region,
    marginPx,
    grownPx: changeBandPx({ area, width, height }),
    fallbacks: grown.fallbacks,
    hasOuterChange,
  }
}

/**
 * Hard region the composite writes: the painted areas grown into the content
 * the model actually drew, in both full-frame and placed-box mode.
 */
export function changeRegion(params: ChangeRegionParams): Uint8Array {
  return changeAnalysis(params).region
}
