import 'server-only'

import { dilateMask } from './dilate'

interface OutsideParams {
  region: Uint8Array
  outer: Uint8Array
}

export interface ExtendsBeyondParams {
  region: Uint8Array
  area: Uint8Array
  width: number
  height: number
  px: number
}

function hasPixelOutside(params: OutsideParams): boolean {
  const { region, outer } = params

  for (const [index, value] of region.entries()) {
    if (value !== 0 && (outer[index] ?? 0) === 0) {
      return true
    }
  }

  return false
}

/**
 * Whether the region reaches past the area by more than `px`, the marker
 * that the model drew content beyond the painted edge.
 */
export function extendsBeyondArea(params: ExtendsBeyondParams): boolean {
  const { region, area, width, height, px } = params
  const outer = dilateMask({ mask: area, width, height, radius: px })

  return hasPixelOutside({ region, outer })
}
