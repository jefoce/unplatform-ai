import 'server-only'

import { clamp, isNil } from 'lodash-es'

import type { RgbaPixels } from './pixels'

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

export interface ComputeFitsParams {
  source: RgbaPixels
  model: RgbaPixels
  exclude: Uint8Array
  shouldRespectExclude: boolean
}

interface FitContextParams extends ComputeFitsParams {
  step: number
}

interface ChannelParams extends FitContextParams {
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

interface Histogram {
  bins: Uint32Array
  count: number
}

interface InitialParams extends FitContextParams {
  channel: number
}

interface ResidualThresholdParams extends ChannelParams {
  fit: ChannelFit
}

interface TrimmedParams extends ChannelParams {
  fit: ChannelFit
  threshold: number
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
  if (sums.count === 0) {
    return null
  }

  const modelVariance = sums.count * sums.modelSquares - sums.modelSum * sums.modelSum
  const sourceVariance = sums.count * sums.sourceSquares - sums.sourceSum * sums.sourceSum

  // A flat side leaves the gain underdetermined. Match the means only.
  if (modelVariance < MIN_MODEL_VARIANCE || sourceVariance < MIN_MODEL_VARIANCE) {
    return { gain: 1, bias: (sums.sourceSum - sums.modelSum) / sums.count }
  }

  const gain = clamp(
    (sums.count * sums.productSum - sums.modelSum * sums.sourceSum) / modelVariance,
    MIN_GAIN,
    MAX_GAIN,
  )

  return { gain, bias: (sums.sourceSum - gain * sums.modelSum) / sums.count }
}

function channelHistogram(params: InitialParams): Histogram {
  const { source, model, exclude, channel, shouldRespectExclude, step } = params
  const bins = new Uint32Array(HISTOGRAM_BINS)
  const total = exclude.length
  let count = 0

  for (let index = 0; index < total; index += step) {
    if ((model.data[index * 4 + 3] ?? 255) === 0) {
      continue
    }

    if (shouldRespectExclude && (exclude[index] ?? 0) !== 0) {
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
 * Median and trimmed range over the sampled pixels, so the changed area
 * cannot drag the starting line the way a raw least-squares fit would.
 */
function initialFit(params: InitialParams): ChannelFit {
  const sourceHistogram = channelHistogram(params)

  const modelParams: InitialParams = {
    source: params.model,
    model: params.model,
    exclude: params.exclude,
    channel: params.channel,
    shouldRespectExclude: params.shouldRespectExclude,
    step: params.step,
  }

  const modelHistogram = channelHistogram(modelParams)

  if (modelHistogram.count === 0 || sourceHistogram.count === 0) {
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

interface SamplePointParams {
  source: RgbaPixels
  model: RgbaPixels
  exclude: Uint8Array
  index: number
  channel: number
  fit: ChannelFit
}

function sampleResidual(params: SamplePointParams): number | null {
  const { source, model, exclude, index, channel, fit } = params

  if ((model.data[index * 4 + 3] ?? 255) === 0 || (exclude[index] ?? 0) !== 0) {
    return null
  }

  const offset = index * 4 + channel
  const modelValue = model.data[offset] ?? 0
  const sourceValue = source.data[offset] ?? 0

  return Math.abs(sourceValue - (fit.gain * modelValue + fit.bias))
}

/**
 * Residual value below which the following fraction of the samples sits.
 */
function residualThreshold(params: ResidualThresholdParams): number {
  const { source, model, exclude, channel, fit, step } = params
  const bins = new Uint32Array(RESIDUAL_BINS)
  const total = exclude.length
  let count = 0

  for (let index = 0; index < total; index += step) {
    const residual = sampleResidual({ source, model, exclude, index, channel, fit })

    if (isNil(residual)) {
      continue
    }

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
  const { source, model, exclude, channel, fit, threshold, step } = params
  const sums = emptySums()
  const total = exclude.length

  for (let index = 0; index < total; index += step) {
    if ((model.data[index * 4 + 3] ?? 255) === 0 || (exclude[index] ?? 0) !== 0) {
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

function finiteChannelFit(fit: ChannelFit): ChannelFit {
  if (!Number.isFinite(fit.gain) || !Number.isFinite(fit.bias)) {
    return { gain: 1, bias: 0 }
  }

  return fit
}

/**
 * Per-channel affine fit. The starting line comes from the sampled pixels,
 * then the largest residuals are dropped so a changed region cannot drag the
 * colour.
 */
function fitChannel(params: ChannelParams): ChannelFit {
  const initial = initialFit(params)
  const threshold = residualThreshold({ ...params, fit: initial })
  const trimmed = fitOf(collectTrimmedSums({ ...params, fit: initial, threshold }))

  return finiteChannelFit(trimmed ?? initial)
}

export function computeFits(params: ComputeFitsParams): ChannelFit[] {
  const total = params.exclude.length
  const step = Math.max(1, Math.floor(total / 450_000))

  return [0, 1, 2].map((channel) => {
    return fitChannel({ ...params, channel, step })
  })
}
