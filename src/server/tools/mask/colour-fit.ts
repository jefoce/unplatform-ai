import 'server-only'

import { maskHasContent } from '@/core/tools/mask/masks'

import { changeRegion } from './change-region'
import { applyFits, type ChannelFit, computeFits, previewModel } from './colour-fit-core'
import { dilateMask } from './dilate'
import type { RgbaPixels } from './pixels'

/**
 * Padding around the mask or change region left out of the final fit.
 */
const FIT_EXCLUDE_PAD_PX = 4
const MIN_FIT_SIDE_PX = FIT_EXCLUDE_PAD_PX * 2

export interface ColourFitResult {
  fitted: ChannelFit[]

  /**
   * Pixels the fitted transform pushed past 0 or 255 before the clamp.
   */
  clamped: number
}

export interface FitModelColourParams {
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array
  isFullFrame: boolean

  /**
   * Guide runs fit outside the grown change region. Every other transport
   * fits outside the mask union itself, because the model may shift the
   * whole crop and change detection would mistake that drift for content.
   */
  isGuide: boolean
}

interface SampledCountParams {
  exclude: Uint8Array
  model: RgbaPixels
}

interface SampleCheck {
  exclude: Uint8Array
  model: RgbaPixels
  index: number
}

function isSampled(params: SampleCheck): boolean {
  const { exclude, model, index } = params

  return (exclude[index] ?? 0) === 0 && (model.data[index * 4 + 3] ?? 255) !== 0
}

function sampledCount(params: SampledCountParams): number {
  const { exclude, model } = params
  let count = 0

  for (const [index] of exclude.entries()) {
    if (isSampled({ exclude, model, index })) {
      count += 1
    }
  }

  return count
}

function skipFit(): ColourFitResult {
  return {
    fitted: [
      { gain: 1, bias: 0 },
      { gain: 1, bias: 0 },
      { gain: 1, bias: 0 },
    ],
    clamped: 0,
  }
}

function guideExclude(params: FitModelColourParams): Uint8Array {
  const { source, model, area, isFullFrame } = params
  const { width, height } = source
  const fullImage = new Uint8Array(width * height)

  const coarseFits = computeFits({
    source,
    model,
    exclude: fullImage,
    shouldRespectExclude: false,
  })

  const preview = previewModel(model, coarseFits)
  const region = changeRegion({ source, model: preview, area, isFullFrame })

  return dilateMask({
    mask: region,
    width,
    height,
    radius: FIT_EXCLUDE_PAD_PX,
  })
}

function finalExcludeFor(params: FitModelColourParams): Uint8Array {
  if (params.isGuide) {
    return guideExclude(params)
  }

  const { area } = params
  const { width, height } = params.source

  return dilateMask({ mask: area, width, height, radius: FIT_EXCLUDE_PAD_PX })
}

/**
 * Per-channel affine from the model output to the base. Guide runs first
 * remove the global shift so the change region is the object, not the whole
 * frame. Other transports fit outside the mask union directly. Each final
 * pass keeps only the pixels outside the exclude region, robustly.
 */
export function fitModelColour(params: FitModelColourParams): ColourFitResult {
  const { source, model, area, isGuide } = params
  const { width, height } = source

  if (width < MIN_FIT_SIDE_PX || height < MIN_FIT_SIDE_PX || !maskHasContent(area)) {
    return skipFit()
  }

  const finalExclude = finalExcludeFor(params)

  if (sampledCount({ exclude: finalExclude, model }) === 0) {
    return skipFit()
  }

  const fitted = computeFits({
    source,
    model,
    exclude: finalExclude,
    shouldRespectExclude: !isGuide,
  })

  return { fitted, clamped: applyFits({ model, fits: fitted }) }
}
