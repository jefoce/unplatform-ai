import { isNil, minBy } from 'lodash-es'

import type { BindingBase } from '../presets/common/binding'
import { primaryBinding } from '../presets/common/bindings'
import type { ImagePreset } from '../presets/image/types'
import type { VideoPreset } from '../presets/video/types'
import type { PriceSource } from '../schemas/generation-record'
import { discountFraction, formatStartPrice } from './format'
import type { PriceLine } from './line-types'
import { type ImageQuoteContext, imageQuoteContext, quoteWithFallback } from './quote'
import type { PricingConfig, SkuTable } from './types'
import { videoQuoteContext } from './video-context'
import { pricePerSecWithFallback, videoFormulaIsApproximate } from './video-rate'

/**
 * Cheapest price a model can bill at, with its unit.
 */
export interface FromPrice {
  usd: number
  listUsd: number | null
  discount: number
  isApproximate: boolean
  isPerSecond: boolean
}

interface VideoFromPriceParams {
  kind: 'video'
  preset: VideoPreset
  skus?: SkuTable
  listSkus?: SkuTable
  lines?: readonly PriceLine[]
  listLines?: readonly PriceLine[]
  source?: PriceSource
}

interface ImageFromPriceParams {
  kind: 'image'
  preset: ImagePreset
  skus?: SkuTable
  listSkus?: SkuTable
  lines?: readonly PriceLine[]
  listLines?: readonly PriceLine[]
  source?: PriceSource
}

export type FromPriceParams = VideoFromPriceParams | ImageFromPriceParams

interface ImageOptionPricesParams {
  preset: ImagePreset
  binding: BindingBase
  skus?: SkuTable
  listSkus?: SkuTable
  lines?: readonly PriceLine[]
  listLines?: readonly PriceLine[]
}

interface ImageOptionPrice {
  usd: number
  listUsd: number
  isApproximate: boolean
}

interface ImageFromPriceChoice {
  usd: number
  listUsd: number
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
  const { preset, skus, listSkus, lines, listLines, source } = params
  const binding = primaryBinding(preset)
  const hasList = !isNil(listSkus) || !isNil(listLines)

  const isApproximate = isVideoFromPriceApproximate({
    pricing: binding.pricing,
    skus,
    lines,
    source,
  })

  let best: ImageFromPriceChoice | null = null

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

    if (isNil(rate)) {
      continue
    }

    let listUsd = rate

    if (hasList) {
      const listed = pricePerSecWithFallback({
        preset,
        binding,
        ctx,
        skus: listSkus,
        lines: listLines,
      })

      if (!isNil(listed)) {
        listUsd = listed
      }
    }

    if (isNil(best) || rate < best.usd) {
      best = { usd: rate, listUsd }
    }
  }

  if (isNil(best)) {
    return null
  }

  return {
    usd: best.usd,
    listUsd: best.listUsd,
    discount: discountFraction(best.usd, best.listUsd),
    isApproximate,
    isPerSecond: true,
  }
}

interface ImageOptionListParams {
  preset: ImagePreset
  binding: BindingBase
  ctx: ImageQuoteContext
  listSkus?: SkuTable
  listLines?: readonly PriceLine[]
  usd: number
}

function imageOptionListUsd(params: ImageOptionListParams): number {
  const { preset, binding, ctx, listSkus, listLines, usd } = params

  if (isNil(listSkus) && isNil(listLines)) {
    return usd
  }

  const listed = quoteWithFallback({ preset, binding, ctx, skus: listSkus, lines: listLines })

  if (isNil(listed)) {
    return usd
  }

  return listed.total
}

function imageOptionPrices(params: ImageOptionPricesParams): ImageOptionPrice[] {
  const { preset, binding, skus, listSkus, lines, listLines } = params
  const resolutions = optionValues(preset.resolutions, preset.defaultResolution)
  const qualities = optionValues(preset.qualities, preset.defaultQuality)
  const prices: ImageOptionPrice[] = []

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

      if (isNil(result)) {
        continue
      }

      const listUsd = imageOptionListUsd({
        preset,
        binding,
        ctx,
        listSkus,
        listLines,
        usd: result.total,
      })

      prices.push({ usd: result.total, listUsd, isApproximate: result.isApproximate })
    }
  }

  return prices
}

function imageFromPrice(params: ImageFromPriceParams): FromPrice | null {
  const { preset, skus, listSkus, lines, listLines, source } = params
  const binding = primaryBinding(preset)
  const options = imageOptionPrices({ preset, binding, skus, listSkus, lines, listLines })
  const cheapest = minBy(options, 'usd')

  if (isNil(cheapest)) {
    return null
  }

  const isApproximate = source === 'fallback' || (source === 'live' && cheapest.isApproximate)

  return {
    usd: cheapest.usd,
    listUsd: cheapest.listUsd,
    discount: discountFraction(cheapest.usd, cheapest.listUsd),
    isApproximate,
    isPerSecond: false,
  }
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
    return formatStartPrice({
      usd: price.usd,
      isApproximate: price.isApproximate,
      unit: 'second',
    })
  }

  return formatStartPrice({
    usd: price.usd,
    isApproximate: price.isApproximate,
    unit: 'image',
  })
}
