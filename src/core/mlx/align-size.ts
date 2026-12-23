import { clamp } from 'lodash-es'

import { pixelLimitOf } from './model-options'
import type { MlxModelPreset } from './model-presets'
import type { MlxSize } from './user-preset'

const SIDE_MIN = 256

/** Moves a size to the nearest one the model accepts, and keeps its shape where it can. */
export function alignSize(size: MlxSize, model: MlxModelPreset): MlxSize {
  const shaped = withinAspect(size, model.maxAspect)
  const scale = fitScale(shaped, model)
  const isReduced = scale < 1

  return {
    width: alignSide({ side: shaped.width * scale, isReduced, model }),
    height: alignSide({ side: shaped.height * scale, isReduced, model }),
  }
}

/** Shortens the long side of a shape that is too narrow for the model. */
function withinAspect(size: MlxSize, maxAspect: number): MlxSize {
  const width = Math.max(size.width, SIDE_MIN)
  const height = Math.max(size.height, SIDE_MIN)

  return { width: Math.min(width, height * maxAspect), height: Math.min(height, width * maxAspect) }
}

/** 1 for a size the model can draw, less for a larger one. */
function fitScale(size: MlxSize, model: MlxModelPreset): number {
  const { width, height } = size
  const byPixels = Math.sqrt(pixelLimitOf(model) / (width * height))
  const bySide = model.maxSide / Math.max(width, height)

  return Math.min(1, byPixels, bySide)
}

interface AlignSideParams {
  side: number
  isReduced: boolean
  model: MlxModelPreset
}

function alignSide(params: AlignSideParams): number {
  const { side, isReduced, model } = params
  let steps = Math.round(side / model.sideStep)

  // A reduced size sits at the limit already, so rounding up could pass it.
  if (isReduced) {
    steps = Math.floor(side / model.sideStep)
  }

  return clamp(steps * model.sideStep, SIDE_MIN, model.maxSide)
}
