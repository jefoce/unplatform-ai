import { isNil, min } from 'lodash-es'

import type { BindingBase } from '../presets/common/binding'
import { primaryBinding } from '../presets/common/bindings'
import type { ImagePreset } from '../presets/image/types'
import type { VideoPreset } from '../presets/video/types'
import type { PriceSource } from '../schemas/generation-record'
import { formatStartPrice } from './format'
import type { PriceLine } from './line-types'
import { imageQuoteContext, quoteWithFallback } from './quote'
import type { PricingConfig, SkuTable } from './types'
import { videoQuoteContext } from './video-context'
import { pricePerSecWithFallback, videoFormulaIsApproximate } from './video-rate'

/**
 * Cheapest price a model can bill at, with its unit.
 */
export interface FromPrice {
  usd: number
  isApproximate: boolean
  isPerSecond: boolean
}

interface VideoFromPriceParams {
  kind: 'video'
  preset: VideoPreset
  skus?: SkuTable
  lines?: readonly PriceLine[]
  source?: PriceSource
}

interface ImageFromPriceParams {
  kind: 'image'
  preset: ImagePreset
  skus?: SkuTable
  lines?: readonly PriceLine[]
  source?: PriceSource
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
  lines?: readonly PriceLine[]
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

interface VideoApproximateParams {
  pricing: PricingConfig
  skus?: SkuTable
  lines?: readonly PriceLine[]
  source?: PriceSource
}

function isVideoFromPriceApproximate(params: VideoApproximateParams): boolean {
  const { pricing, skus, lines, source } = params

  if (videoFormulaIsApproximate(pricing)) {
    return true
  }

  if (isNil(pricing.billing)) {
    return false
  }

  return source === 'fallback' || (isNil(source) && isNil(skus) && isNil(lines))
}

function videoFromPrice(params: VideoFromPriceParams): FromPrice | null {
  const { preset, skus, lines, source } = params
  const binding = primaryBinding(preset)

  const isApproximate = isVideoFromPriceApproximate({
    pricing: binding.pricing,
    skus,
    lines,
    source,
  })

  let best: number | null = null

  for (const resolution of preset.resolutions) {
    const ctx = videoQuoteContext({
      preset,
      input: {
        resolution,
        aspect: preset.defaultAspectRatio,
        quality: null,
        audio: preset.audio.default,
        duration: preset.duration.default,
        promptChars: 0,
        references: { image: 0, video: 0, audio: 0 },
        frameImages: 0,
        referenceSeconds: 0,
      },
    })

    const rate = pricePerSecWithFallback({ preset, binding, ctx, skus, lines })

    if (!isNil(rate) && (isNil(best) || rate < best)) {
      best = rate
    }
  }

  if (isNil(best)) {
    return null
  }

  return {
    usd: best,
    isApproximate,
    isPerSecond: true,
  }
}

function imageOptionPrices(params: ImageOptionPricesParams): number[] {
  const { preset, binding, skus, lines } = params
  const resolutions = optionValues(preset.resolutions, preset.defaultResolution)
  const qualities = optionValues(preset.qualities, preset.defaultQuality)
  const prices: number[] = []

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

      const result = quoteWithFallback({ preset, binding, ctx, skus, lines })

      if (!isNil(result)) {
        prices.push(result.total)
      }
    }
  }

  return prices
}

function imageFromPrice(params: ImageFromPriceParams): FromPrice | null {
  const { preset, skus, lines } = params
  const binding = primaryBinding(preset)
  const cheapest = min(imageOptionPrices({ preset, binding, skus, lines }))

  if (isNil(cheapest)) {
    return null
  }

  // Image rows always show an exact "from" amount, token-derived or not.
  return { usd: cheapest, isApproximate: false, isPerSecond: false }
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
 * "from $0.12/s+", "from ≈ $0.07/s+", "from $0.02+" or "Price unknown".
 */
export function fromPriceText(price: FromPrice | null): string {
  if (isNil(price)) {
    return 'Price unknown'
  }

  return `from ${fromPriceAmount(price)}`
}

/**
 * Bare amount for one from price, without the "from" prefix.
 */
function fromPriceAmount(price: FromPrice): string {
  if (price.isPerSecond) {
    return formatFromRate({ value: price.usd, isApproximate: price.isApproximate })
  }

  return formatStartPrice({
    usd: price.usd,
    isApproximate: price.isApproximate,
    unit: 'image',
  })
}

/**
 * Per-second starting price, with one estimate mark for a token-derived rate.
 */
function formatFromRate(params: FormatFromRateParams): string {
  const { value, isApproximate } = params

  return formatStartPrice({ usd: value, isApproximate, unit: 'second' })
}
