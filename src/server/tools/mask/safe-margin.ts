import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_SAFE_MARGIN_MIN_PX, MASK_SAFE_MARGIN_RATIO } from '@/core/constants'
import { maskBounds } from '@/core/tools/mask/masks'

import { dilateMask } from './dilate'
import { clipToCoverage } from './mask-coverage'

export interface SafeMarginParams {
  area: Uint8Array
  width: number
  height: number
}

export interface SafeMarginRegionParams extends SafeMarginParams {
  covered: Uint8Array
}

/**
 * Safe margin width: six percent of the area's longest side, at least eight
 * pixels. The model's pixels inside it are used in full.
 */
export function safeMarginPx(params: SafeMarginParams): number {
  const { area, width, height } = params
  const bounds = maskBounds({ mask: area, width, height })

  if (isNil(bounds)) {
    return 0
  }

  const longest = Math.max(bounds.w * width, bounds.h * height)

  return Math.max(MASK_SAFE_MARGIN_MIN_PX, Math.round(MASK_SAFE_MARGIN_RATIO * longest))
}

/**
 * The painted area dilated by the safe margin, clipped to what the model covers.
 */
export function safeMarginRegion(params: SafeMarginRegionParams): Uint8Array {
  const { area, width, height, covered } = params
  const region = dilateMask({ mask: area, width, height, radius: safeMarginPx(params) })

  clipToCoverage({ region, covered })

  return region
}
