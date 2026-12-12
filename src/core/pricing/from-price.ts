import { isNil, minBy } from 'lodash-es'

import type { BindingBase } from '../presets/common/binding'
import { primaryBinding } from '../presets/common/bindings'
import type { ImagePreset } from '../presets/image/types'
import type { VideoPreset } from '../presets/video/types'
import { formatUsd } from './format'
import { imageQuoteContext, pricePerSecWithFallback, quoteWithFallback } from './quote'
import type { SkuTable } from './types'

export const FROM_PRICE_UNITS = ['second', 'image'] as const

export type FromPriceUnit = (typeof FROM_PRICE_UNITS)[number]

/**
 * Cheapest price a model can bill at, with its unit.
 */
export interface FromPrice {
  usd: number
  isApproximate: boolean
  unit: FromPriceUnit
}

interface VideoFromPriceParams {
  kind: 'video'
  preset: VideoPreset
  skus?: SkuTable
}

interface ImageFromPriceParams {
  kind: 'image'
  preset: ImagePreset
  skus?: SkuTable
}

export type FromPriceParams = VideoFromPriceParams | ImageFromPriceParams

interface FormatFromRateParams {
  value: number
  isApproximate: boolean
}

interface ImageOptionPricesParams {
  preset: ImagePreset
  binding: BindingBase
  skus?: SkuTable
}

interface OptionPrices {
  usd: number
  isApproximate: boolean
}

interface OptionValue<T> {
  value: T
}

function optionValues<T>(
  options: readonly OptionValue<T>[] | null,
  fallback: T | null,
): readonly (T | null)[] {
  if (isNil(options)) {
    return [fallback]
  }

  return options.map((option) => {
    return option.value
  })
}

function videoFromPrice(params: VideoFromPriceParams): FromPrice | null {
  const { preset, skus } = params
  const binding = primaryBinding(preset)

  const base = {
    preset,
    binding,
    ctx: {
      aspect: preset.defaultAspectRatio,
      audio: preset.audio.default,
      hasVideoInput: false,
    },
    skus,
  }

  let best: number | null = null

  for (const resolution of preset.resolutions) {
    const rate = pricePerSecWithFallback({ ...base, ctx: { ...base.ctx, resolution } })

    if (!isNil(rate) && (isNil(best) || rate < best)) {
      best = rate
    }
  }

  if (isNil(best)) {
    return null
  }

  return {
    usd: best,
    isApproximate: binding.pricing.formula === 'videoTokens',
    unit: 'second',
  }
}

function imageOptionPrices(params: ImageOptionPricesParams): OptionPrices[] {
  const { preset, binding, skus } = params
  const resolutions = optionValues(preset.resolutions, preset.defaultResolution)
  const qualities = optionValues(preset.qualities, preset.defaultQuality)
  const prices: OptionPrices[] = []

  for (const resolution of resolutions) {
    for (const quality of qualities) {
      const ctx = imageQuoteContext(preset, {
        count: 1,
        aspectRatio: preset.defaultAspectRatio,
        resolution,
        quality,
        background: preset.defaultBackground,
        references: [],
        promptChars: 0,
      })

      const result = quoteWithFallback({ preset, binding, ctx, skus })

      if (!isNil(result)) {
        prices.push({ usd: result.total, isApproximate: result.isApproximate })
      }
    }
  }

  return prices
}

function imageFromPrice(params: ImageFromPriceParams): FromPrice | null {
  const { preset, skus } = params
  const binding = primaryBinding(preset)
  const cheapest = minBy(imageOptionPrices({ preset, binding, skus }), 'usd')

  if (isNil(cheapest)) {
    return null
  }

  return { usd: cheapest.usd, isApproximate: cheapest.isApproximate, unit: 'image' }
}

/**
 * Cheapest billable option over live SKUs, then the preset fallback.
 * Null only when neither source can price the model.
 */
export function fromPrice(params: FromPriceParams): FromPrice | null {
  if (params.kind === 'video') {
    return videoFromPrice(params)
  }

  return imageFromPrice(params)
}

/**
 * "from $0.12/s", "from ≈ $0.07/s", "from $0.02" or "Price unknown".
 */
export function fromPriceText(price: FromPrice | null): string {
  if (isNil(price)) {
    return 'Price unknown'
  }

  let amount = formatUsd(price.usd)

  if (price.isApproximate) {
    amount = `\u2248 ${amount}`
  }

  if (price.unit === 'second') {
    return `from ${amount}/s`
  }

  return `from ${amount}`
}

/**
 * Per-second formatter that marks a token-derived rate as approximate.
 */
export function formatFromRate(params: FormatFromRateParams): string {
  const { value, isApproximate } = params

  if (isApproximate) {
    return `\u2248 ${formatUsd(value)}/s`
  }

  return `${formatUsd(value)}/s`
}
