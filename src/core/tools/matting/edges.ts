import { clamp } from 'lodash-es'

import { MATTING_ALPHA_THRESHOLD } from '../../constants'
import type { ToolEdgeMode } from '../tool-inputs'

export interface MaskEdgesParams {
  mask: Float32Array
  edge: ToolEdgeMode
}

/**
 * Keeps every mask value as a fractional alpha byte.
 * The mask already carries the feather.
 */
export function softEdgeAlpha(mask: Float32Array): Uint8ClampedArray {
  return Uint8ClampedArray.from(mask, (value) => {
    return Math.round(clamp(value, 0, 1) * 255)
  })
}

/**
 * Cuts the mask at the alpha threshold into a binary alpha byte.
 */
export function hardEdgeAlpha(mask: Float32Array): Uint8ClampedArray {
  return Uint8ClampedArray.from(mask, (value) => {
    if (value >= MATTING_ALPHA_THRESHOLD) {
      return 255
    }

    return 0
  })
}

export function edgeAlpha(params: MaskEdgesParams): Uint8ClampedArray {
  const { mask, edge } = params

  if (edge === 'hard') {
    return hardEdgeAlpha(mask)
  }

  return softEdgeAlpha(mask)
}
