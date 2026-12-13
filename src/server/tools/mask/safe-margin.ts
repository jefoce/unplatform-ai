import 'server-only'

import { isNil } from 'lodash-es'

import { maskBounds } from '@/core/tools/mask/masks'

import { dilateMask } from './dilate'
import { clipToCoverage } from './mask-coverage'

const SAFE_MARGIN_RATIO = 0.06
const SAFE_MARGIN_MIN_PX = 8
const CHANGE_BAND_RATIO = 0.25

export interface SafeMarginParams {
  area: Uint8Array
  width: number
  height: number
}

export interface SafeMarginRegionParams extends SafeMarginParams {
  covered: Uint8Array
}

/**
 * Longest side of the painted area in pixels, the base for both radii.
 */
function areaLongestPx(params: SafeMarginParams): number {
  const { area, width, height } = params
  const bounds = maskBounds({ mask: area, width, height })

  if (isNil(bounds)) {
    return 0
  }

  return Math.max(bounds.w * width, bounds.h * height)
}

/**
 * Safe margin width: six percent of the area's longest side, at least eight
 * pixels. The model's pixels inside it are used in full.
 */
export function safeMarginPx(params: SafeMarginParams): number {
  return Math.max(SAFE_MARGIN_MIN_PX, Math.round(SAFE_MARGIN_RATIO * areaLongestPx(params)))
}

/**
 * Radius the change growth may reach: a quarter of the area's longest side.
 */
export function changeBandPx(params: SafeMarginParams): number {
  return Math.max(3, Math.round(CHANGE_BAND_RATIO * areaLongestPx(params)))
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
