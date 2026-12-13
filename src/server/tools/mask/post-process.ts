import 'server-only'

import { clamp } from 'lodash-es'

import { featherMask } from '@/core/tools/mask/mask-ops'

import { changeRegion } from './change-region'
import { finalFeatherPx } from './final-feather'
import type { RgbaPixels } from './pixels'
import { extendsBeyondArea } from './region-extent'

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
 * When the content stays inside the painted area the feather fades to zero at
 * the edge, so a flat change ramps inward and leaves no step. When the model
 * drew past the area the whole grown region is opaque and the feather ramps
 * outward, where the model is close to the source, so the crossed content is
 * never cut.
 */
export function buildFinalMask(params: FinalMaskParams): Uint8Array {
  const { source, model, area, isFullFrame } = params
  const { width, height } = source
  const featherPx = finalFeatherPx(width, height)
  const region = changeRegion({ source, model, area, isFullFrame })
  const hasOuter = extendsBeyondArea({ region, area, width, height, px: 1 })

  if (hasOuter) {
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

  const feathered = featherMask({ mask: region, width, height, px: featherPx })

  // A blurred flat edge sits at half value on the boundary. Two times that
  // minus full moves the crossing to zero, so the ramp lives inside only.
  for (const index of feathered.keys()) {
    feathered[index] = clamp((feathered[index] ?? 0) * 2 - 255, 0, 255)
  }

  return feathered
}
