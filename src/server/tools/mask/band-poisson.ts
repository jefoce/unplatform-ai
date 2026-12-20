import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_POISSON_HALF_MIN_PX } from '@/core/constants'

import {
  type BandBlendParams,
  bandBounds,
  collectBandPixels,
  directComposite,
  isBandValue,
  solveIsEmpty,
} from './band-blend'
import { solveBandHalfRes } from './band-poisson-half'
import { BAND_CHANNELS, buildSolveState, type SolveState, solveState } from './band-poisson-solve'

/**
 * Gradient-domain Poisson blend restricted to the geometric feather band.
 * Copies model gradients on the model side and source gradients elsewhere,
 * with core model and outside source as fixed boundaries.
 */
function writeSolution(out: Buffer, state: SolveState): void {
  for (const [id, pixel] of state.pixels.entries()) {
    for (let channel = 0; channel < BAND_CHANNELS; channel += 1) {
      const value = state.values[id * BAND_CHANNELS + channel] ?? 0

      out[pixel.offset + channel] = Math.max(0, Math.min(255, Math.round(value)))
    }
  }
}

export function blendBandPoisson(params: BandBlendParams): Buffer {
  const { source, model, alpha, geometric } = params
  const { width, height } = source
  const bounds = bandBounds({ geometric, width, height })
  const out = directComposite(params)

  if (isNil(bounds)) {
    return out
  }

  const pixels = collectBandPixels({ geometric, model, width, bounds }).filter((pixel) => {
    return isBandValue(alpha[pixel.offset / 4] ?? 0)
  })

  if (solveIsEmpty(pixels)) {
    return out
  }

  if (pixels.length >= MASK_POISSON_HALF_MIN_PX) {
    const solved = solveBandHalfRes({ params, out, bounds })

    if (!isNil(solved)) {
      return solved
    }
  }

  const state = buildSolveState({ source, model, alpha, pixels, bounds })

  solveState(state)
  writeSolution(out, state)

  return out
}
