import 'server-only'

import { clamp } from 'lodash-es'

import { changeRegion } from './change-region'
import { dilateMask } from './dilate'
import type { RgbaPixels } from './pixels'

/**
 * Padding around the change region left out of the final fit.
 */
const FIT_EXCLUDE_PAD_PX = 4
const HISTOGRAM_BINS = 256
const INITIAL_TRIM = 0.25
const RESIDUAL_TRIM = 0.2
const RESIDUAL_BINS = 512
const MIN_MODEL_IQR = 4
const MIN_MODEL_VARIANCE = 1e-3
const MIN_GAIN = 0.25
const MAX_GAIN = 4

export interface ChannelFit {
  gain: number
  bias: number
}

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
}

interface ChannelParams {
  source: RgbaPixels
  model: RgbaPixels
  exclude: Uint8Array
  channel: number
}

interface SampleSums {
  count: number
  sourceSum: number
  sourceSquares: number
  modelSum: number
  modelSquares: number
  productSum: number
}

interface ApplyParams {
  model: RgbaPixels
  fits: readonly ChannelFit[]
}

interface Histogram {
  bins: Uint32Array
  count: number
}

interface InitialParams {
  source: RgbaPixels
  model: RgbaPixels
  channel: number
}

interface ResidualThresholdParams extends ChannelParams {
  fit: ChannelFit
}

interface TrimmedParams {
  source: RgbaPixels
  model: RgbaPixels
  exclude: Uint8Array
  channel: number
  fit: ChannelFit
  threshold: number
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

function emptySums(): SampleSums {
  return {
    count: 0,
    sourceSum: 0,
    sourceSquares: 0,
    modelSum: 0,
    modelSquares: 0,
    productSum: 0,
  }
}

function fitOf(sums: SampleSums): ChannelFit | null {
  const variance = sums.count * sums.modelSquares - sums.modelSum * sums.modelSum

  if (sums.count === 0) {
    return null
  }

  if (variance < MIN_MODEL_VARIANCE) {
    return { gain: 1, bias: (sums.sourceSum - sums.modelSum) / sums.count }
  }

  const gain = clamp(
    (sums.count * sums.productSum - sums.modelSum * sums.sourceSum) / variance,
    MIN_GAIN,
    MAX_GAIN,
  )

  return { gain, bias: (sums.sourceSum - gain * sums.modelSum) / sums.count }
}

function channelHistogram(params: InitialParams): Histogram {
  const { source, model, channel } = params
  const bins = new Uint32Array(HISTOGRAM_BINS)
  let count = 0

  for (let index = 0; index < source.width * source.height; index += 1) {
    if ((model.data[index * 4 + 3] ?? 255) === 0) {
      continue
    }

    const value = source.data[index * 4 + channel] ?? 0

    bins[value] = (bins[value] ?? 0) + 1
    count += 1
  }

  return { bins, count }
}

function quantileOf(histogram: Histogram, fraction: number): number {
  const target = Math.max(1, Math.round(histogram.count * fraction))
  let seen = 0

  for (const [value, bin] of histogram.bins.entries()) {
    seen += bin

    if (seen >= target) {
      return value
    }
  }

  return HISTOGRAM_BINS - 1
}

/**
 * True when the channel carries no spread to fit a gain.
 */
function isEmptyChannel(histogram: Histogram): boolean {
  return (
    quantileOf(histogram, 1 - INITIAL_TRIM) - quantileOf(histogram, INITIAL_TRIM) < MIN_MODEL_IQR
  )
}

/**
 * Median and trimmed range over the whole image, so the changed area cannot
 * drag the starting line the way a raw least-squares fit would.
 */
function initialFit(params: InitialParams): ChannelFit {
  const sourceHistogram = channelHistogram(params)

  const modelParams: InitialParams = {
    source: params.model,
    model: params.model,
    channel: params.channel,
  }

  const modelHistogram = channelHistogram(modelParams)

  if (modelHistogram.count === 0) {
    return { gain: 1, bias: 0 }
  }

  const sourceMedian = quantileOf(sourceHistogram, 0.5)
  const modelMedian = quantileOf(modelHistogram, 0.5)

  if (isEmptyChannel(sourceHistogram) || isEmptyChannel(modelHistogram)) {
    return { gain: 1, bias: sourceMedian - modelMedian }
  }

  const sourceRange =
    quantileOf(sourceHistogram, 1 - INITIAL_TRIM) - quantileOf(sourceHistogram, INITIAL_TRIM)

  const modelRange =
    quantileOf(modelHistogram, 1 - INITIAL_TRIM) - quantileOf(modelHistogram, INITIAL_TRIM)

  const gain = clamp(sourceRange / modelRange, MIN_GAIN, MAX_GAIN)

  return { gain, bias: sourceMedian - gain * modelMedian }
}

/**
 * Residual value below which the following fraction of the samples sits.
 */
function residualThreshold(params: ResidualThresholdParams): number {
  const { source, model, exclude, channel, fit } = params
  const bins = new Uint32Array(RESIDUAL_BINS)
  let count = 0

  for (const [index] of exclude.entries()) {
    if (!isSampled({ exclude, model, index })) {
      continue
    }

    const offset = index * 4 + channel
    const modelValue = model.data[offset] ?? 0
    const sourceValue = source.data[offset] ?? 0
    const residual = Math.abs(sourceValue - (fit.gain * modelValue + fit.bias))
    const bin = Math.min(RESIDUAL_BINS - 1, Math.floor(residual))

    bins[bin] = (bins[bin] ?? 0) + 1
    count += 1
  }

  const target = Math.round(count * (1 - RESIDUAL_TRIM))
  let seen = 0

  for (const [bin, value] of bins.entries()) {
    seen += value

    if (seen >= target) {
      return bin + 0.5
    }
  }

  return RESIDUAL_BINS - 0.5
}

function collectTrimmedSums(params: TrimmedParams): SampleSums {
  const { source, model, exclude, channel, fit, threshold } = params
  const sums = emptySums()

  for (const [index] of exclude.entries()) {
    if (!isSampled({ exclude, model, index })) {
      continue
    }

    const offset = index * 4 + channel
    const modelValue = model.data[offset] ?? 0
    const sourceValue = source.data[offset] ?? 0
    const residual = Math.abs(sourceValue - (fit.gain * modelValue + fit.bias))

    if (residual > threshold) {
      continue
    }

    sums.count += 1
    sums.sourceSum += sourceValue
    sums.sourceSquares += sourceValue * sourceValue
    sums.modelSum += modelValue
    sums.modelSquares += modelValue * modelValue
    sums.productSum += sourceValue * modelValue
  }

  return sums
}

/**
 * Per-channel affine fit. The starting line comes from the whole image, then
 * the largest residuals are dropped so a changed region cannot drag the colour.
 */
function fitChannel(params: ChannelParams): ChannelFit {
  const initial = initialFit(params)
  const threshold = residualThreshold({ ...params, fit: initial })
  const trimmed = fitOf(collectTrimmedSums({ ...params, fit: initial, threshold }))

  return trimmed ?? initial
}

function computeFits(params: Omit<ChannelParams, 'channel'>): ChannelFit[] {
  return [0, 1, 2].map((channel) => {
    return fitChannel({ ...params, channel })
  })
}

/**
 * Applies a fit to every pixel of the model output, counting the values that
 * needed a clamp.
 */
function applyFits(params: ApplyParams): number {
  const { model, fits } = params
  let clamped = 0

  for (let index = 0; index < model.data.length; index += 4) {
    for (const [channel, fit] of fits.entries()) {
      const value = model.data[index + channel] ?? 0
      const mapped = value * fit.gain + fit.bias

      if (mapped < 0 || mapped > 255) {
        clamped += 1
      }

      model.data[index + channel] = Math.round(clamp(mapped, 0, 255))
    }
  }

  return clamped
}

function previewModel(model: RgbaPixels, fits: readonly ChannelFit[]): RgbaPixels {
  const preview = { ...model, data: Buffer.from(model.data) }

  applyFits({ model: preview, fits })

  return preview
}

/**
 * Per-channel affine from the model output to the base. The first pass removes
 * the global shift so the change region is the object, not the whole frame.
 * The final pass fits only the pixels outside that region, robustly.
 */
export function fitModelColour(params: FitModelColourParams): ColourFitResult {
  const { source, model, area, isFullFrame } = params
  const { width, height } = source
  const fullImage = new Uint8Array(width * height)
  const coarseFits = computeFits({ source, model, exclude: fullImage })
  const preview = previewModel(model, coarseFits)
  const region = changeRegion({ source, model: preview, area, isFullFrame })

  const finalExclude = dilateMask({
    mask: region,
    width,
    height,
    radius: FIT_EXCLUDE_PAD_PX,
  })

  const fitted = computeFits({ source, model, exclude: finalExclude })

  return { fitted, clamped: applyFits({ model, fits: fitted }) }
}
