import 'server-only'

import { clamp, isNil } from 'lodash-es'

import { maskBounds } from '@/core/tools/mask/masks'

import { dilateMask } from './dilate'
import type { RgbaPixels } from './pixels'

const CHANGE_DILATE_RATIO = 0.25
const MIN_STD = 1e-3

export interface MatchColourParams {
  source: RgbaPixels
  model: RgbaPixels

  /**
   * Hard area mask. The fit leaves out this area and its dilation.
   */
  area: Uint8Array
}

interface ChannelFit {
  gain: number
  bias: number
}

interface Stats {
  mean: number
  std: number
}

interface ChannelStats {
  source: Stats
  model: Stats
}

interface SumParams {
  data: Buffer
  model: RgbaPixels
  exclude: Uint8Array
  channel: number
}

interface VarianceParams extends SumParams {
  mean: number
}

interface FitParams {
  source: RgbaPixels
  model: RgbaPixels
  exclude: Uint8Array
  channel: number
}

interface SumResult {
  sum: number
  count: number
}

interface SampleParams {
  index: number
  excludeValue: number
  model: RgbaPixels
}

interface AreaRadiusParams {
  area: Uint8Array
  width: number
  height: number
}

/**
 * Dilation used by the fit and the change blobs, a quarter of the area.
 */
export function areaDilationPx(params: AreaRadiusParams): number {
  const { area, width, height } = params
  const bounds = maskBounds({ mask: area, width, height })

  if (isNil(bounds)) {
    return 0
  }

  const longest = Math.max(bounds.w * width, bounds.h * height)

  return Math.max(3, Math.round(CHANGE_DILATE_RATIO * longest))
}

/**
 * A fit sample is opaque and sits outside the excluded band.
 */
function isFitSample(params: SampleParams): boolean {
  const { index, excludeValue, model } = params

  return excludeValue === 0 && (model.data[index * 4 + 3] ?? 255) !== 0
}

function channelSum(params: SumParams): SumResult {
  const { data, model, exclude, channel } = params
  let sum = 0
  let count = 0

  for (const [index, excludeValue] of exclude.entries()) {
    if (!isFitSample({ index, excludeValue, model })) {
      continue
    }

    sum += data[index * 4 + channel] ?? 0
    count += 1
  }

  return { sum, count }
}

function channelStd(params: VarianceParams): number {
  const { data, model, exclude, channel, mean } = params
  let total = 0
  let count = 0

  for (const [index, excludeValue] of exclude.entries()) {
    if (!isFitSample({ index, excludeValue, model })) {
      continue
    }

    total += ((data[index * 4 + channel] ?? 0) - mean) ** 2
    count += 1
  }

  if (count === 0) {
    return 0
  }

  return Math.sqrt(total / count)
}

function fitStats(params: FitParams): ChannelStats {
  const sourceSum = channelSum({ ...params, data: params.source.data })
  const modelSum = channelSum({ ...params, data: params.model.data })

  if (sourceSum.count === 0) {
    return {
      source: { mean: 0, std: 0 },
      model: { mean: 0, std: 0 },
    }
  }

  const sourceMean = sourceSum.sum / sourceSum.count
  const modelMean = modelSum.sum / modelSum.count

  return {
    source: {
      mean: sourceMean,
      std: channelStd({ ...params, data: params.source.data, mean: sourceMean }),
    },
    model: {
      mean: modelMean,
      std: channelStd({ ...params, data: params.model.data, mean: modelMean }),
    },
  }
}

function fitChannel(params: FitParams): ChannelFit {
  const { source, model } = fitStats(params)

  if (model.std < MIN_STD) {
    return { gain: 1, bias: source.mean - model.mean }
  }

  const gain = clamp(source.std / model.std, 0.25, 4)

  return { gain, bias: source.mean - gain * model.mean }
}

/**
 * Per-channel affine from the model output to the base, fitted only on
 * pixels outside the area and its dilation.
 */
export function matchModelColour(params: MatchColourParams): void {
  const { source, model, area } = params
  const radius = areaDilationPx({ area, width: source.width, height: source.height })
  const exclude = dilateMask({ mask: area, width: source.width, height: source.height, radius })

  const fits = [0, 1, 2].map((channel) => {
    return fitChannel({ source, model, exclude, channel })
  })

  for (const index of exclude.keys()) {
    const offset = index * 4

    for (const [channel, fit] of fits.entries()) {
      const value = model.data[offset + channel] ?? 0

      model.data[offset + channel] = Math.round(clamp(value * fit.gain + fit.bias, 0, 255))
    }
  }
}
