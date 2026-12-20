import 'server-only'

import { isNil } from 'lodash-es'

import { buildChangeSupport } from './change-support'
import { buildBandAlpha, maskBandPx, nonZeroBounds } from './mask-band'
import type { RgbaPixels } from './pixels'
import { changeBandPx, safeMarginPx } from './safe-margin'

export interface FinalMaskParams {
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array

  /**
   * Whether the model covers the whole frame. A layer placed into the area
   * box only reaches the pixels it covers.
   */
  isFullFrame: boolean
}

export interface FinalMaskDebug {
  alpha: Uint8Array
  region: Uint8Array
  marginPx: number
  grownPx: number
  fallbacks: number
  featherPx: number
}

/**
 * Change support and smoothstep band for the final composite, with the
 * numbers a run keeps for debugging. The band follows the pixels whose colour
 * moved and ramps with a distance transform over a width scaled by the
 * region's short side, capped by the safe margin.
 */
export function buildMaskFromArea(params: FinalMaskParams): FinalMaskDebug {
  const { source, model, area, isFullFrame } = params
  const { width, height } = source
  const marginPx = safeMarginPx({ area, width, height })
  const grownPx = changeBandPx({ area, width, height })
  const support = buildChangeSupport({ source, model, area, isFullFrame })
  const region = support.core
  const bounds = nonZeroBounds({ mask: region, width, height })

  if (isNil(bounds)) {
    return {
      alpha: new Uint8Array(width * height),
      region,
      marginPx,
      grownPx,
      fallbacks: 0,
      featherPx: 0,
    }
  }

  const shortSide = Math.min(bounds.right - bounds.left + 1, bounds.bottom - bounds.top + 1)
  const bandPx = maskBandPx({ shortSide, marginPx })

  const alpha = buildBandAlpha({
    core: region,
    content: support.difference,
    width,
    height,
    bandPx,
  })

  return {
    alpha,
    region,
    marginPx,
    grownPx,
    fallbacks: 0,
    featherPx: bandPx,
  }
}

export function buildFinalMaskDebug(params: FinalMaskParams): FinalMaskDebug {
  return buildMaskFromArea(params)
}

export function buildFinalMask(params: FinalMaskParams): Uint8Array {
  return buildMaskFromArea(params).alpha
}
