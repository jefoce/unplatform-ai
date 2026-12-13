import 'server-only'

import { clamp } from 'lodash-es'

import { featherMask } from '@/core/tools/mask/mask-ops'

import { changeAnalysis } from './change-region'
import { finalFeatherPx } from './final-feather'
import type { RgbaPixels } from './pixels'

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

/**
 * Area plus the content grown into it, feathered for the final paste.
 *
 * When the model drew past the area the whole region is opaque and the feather
 * ramps outward, where the model is close to the source, so the crossed content
 * is never cut. When the change stays inside the area the feather ramps inward
 * over the safe margin, so a flat change keeps no step at the edge.
 */
export function buildFinalMask(params: FinalMaskParams): Uint8Array {
  const { source, model, area, isFullFrame } = params
  const { width, height } = source
  const featherPx = finalFeatherPx(width, height)
  const { region, marginPx, outerChanged } = changeAnalysis({ source, model, area, isFullFrame })

  if (!outerChanged) {
    const smoothPx = Math.max(featherPx, marginPx)
    const feathered = featherMask({ mask: area, width, height, px: smoothPx })

    // A blurred flat edge sits at half value on the boundary. Two times that
    // minus full moves the crossing to zero, so the ramp lives inside only.
    for (const index of feathered.keys()) {
      feathered[index] = clamp((feathered[index] ?? 0) * 2 - 255, 0, 255)
    }

    return feathered
  }

  const feathered = featherMask({ mask: region, width, height, px: featherPx })

  for (const index of feathered.keys()) {
    if ((region[index] ?? 0) === 0) {
      feathered[index] = clamp((feathered[index] ?? 0) * 2, 0, 255)
    } else {
      feathered[index] = 255
    }
  }

  return feathered
}
