import 'server-only'

import { clamp, isNil } from 'lodash-es'

import {
  type BandBlendParams,
  bandBounds,
  collectBandPixels,
  directComposite,
  solveIsEmpty,
} from './band-blend'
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

      out[pixel.offset + channel] = clamp(Math.round(value), 0, 255)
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

  const pixels = collectBandPixels({ geometric, model, width, bounds })

  if (solveIsEmpty(pixels)) {
    return out
  }

  const state = buildSolveState({ source, model, alpha, pixels, bounds })

  solveState(state)
  writeSolution(out, state)

  return out
}
