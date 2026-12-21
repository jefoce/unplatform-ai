import 'server-only'

import { isNil } from 'lodash-es'

import { planImageCalls } from '@/core/plan-image-calls'
import type { BindingBase } from '@/core/presets/common/binding'
import { primaryBinding } from '@/core/presets/common/bindings'
import { endpointIdFromPresetId } from '@/core/presets/custom'
import type { ImagePreset } from '@/core/presets/image/types'
import { lastImageCalibrationActual, learnedQuoteUsd } from '@/core/pricing/calibration'
import { imagePriceContext } from '@/core/pricing/image-context'
import { lastActualImagePrice } from '@/core/pricing/learned'
import { type ImageQuoteContext, imageUnitOf, learnedImageQuote } from '@/core/pricing/quote'
import { quoteImageWithFallback } from '@/core/pricing/quote-fallback'
import type { PricingConfig, Quote, QuoteSource } from '@/core/pricing/types'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ImageGenerationInput, ImageRecord } from '@/core/schemas/image-record'

import { isMockMode } from '../config/mock-mode'
import { HttpError } from '../errors'
import { getEndpoint } from '../providers/custom/endpoint-source'
import { resolveCustomRunPrice } from '../providers/custom/pricing'
import { listImages } from '../repos/images'
import { imageRateStamp, type LiveImageFields, loadImageLive } from './image-price-lines'
import type { ImagePrice } from './image-price-types'
import { unknownLinePrice } from './image-price-unpriced'
import { resolveRunPricing } from './run-pricing'

interface ImagePriceParams {
  preset: ImagePreset
  input: ImageGenerationInput
  promptChars?: number
}

interface UnpricedImagePriceParams {
  preset: ImagePreset
  input: ImageGenerationInput
  pricing: PricingConfig
  records: readonly ImageRecord[]
}

function unpricedImagePrice(params: UnpricedImagePriceParams): ImagePrice {
  const { preset, input, pricing, records } = params
  const actualUsd = lastActualImagePrice({ preset, input, records, rateStamp: null })

  if (isNil(actualUsd)) {
    // A preset without a matching output line cannot be priced.
    throw new HttpError(400, 'This model cannot be priced')
  }

  return {
    estimatedUsd: actualUsd,
    priceSource: 'fallback',
    rateStamp: null,
    quote: learnedImageQuote({ pricing, actualUsd, count: input.count }),
  }
}

interface MissingImagePriceParams {
  preset: ImagePreset
  input: ImageGenerationInput
  pricing: PricingConfig
  fields: LiveImageFields
  reason: string | null
  records: readonly ImageRecord[]
  rateStamp: string | null
}

function missingImagePrice(params: MissingImagePriceParams): ImagePrice {
  const { preset, input, pricing, fields, reason, records, rateStamp } = params

  if (!isNil(pricing.billing)) {
    if (fields.live?.source === 'live') {
      return unknownLinePrice({
        pricing,
        reason: reason ?? `missing live pricing line for ${preset.id}`,
        rateStamp,
      })
    }

    // A preset without a matching output line cannot be priced.
    throw new HttpError(400, 'This model cannot be priced')
  }

  return unpricedImagePrice({ preset, input, pricing, records })
}

interface PricedImageParams {
  preset: ImagePreset
  input: ImageGenerationInput
  pricing: PricingConfig
  binding: BindingBase
  ctx: ImageQuoteContext
  fields: LiveImageFields
  quote: Quote
  reason: string | null
  records: readonly ImageRecord[]
  rateStamp: string | null
}

interface ImageLearnedUsdParams {
  preset: ImagePreset
  input: ImageGenerationInput
  records: readonly ImageRecord[]
  quote: Quote
  rateStamp: string | null
}

function imageLearnedUsd(params: ImageLearnedUsdParams): number | null {
  const { preset, input, records, quote, rateStamp } = params

  if (!quote.isApproximate) {
    return null
  }

  return learnedQuoteUsd(
    quote.total,
    lastImageCalibrationActual({ preset, input, records, rateStamp }),
  )
}

function pricedImage(params: PricedImageParams): ImagePrice {
  const { preset, input, pricing, binding, ctx, fields, quote, reason, records, rateStamp } = params
  const discount = fields.live?.discountPct ?? 0
  let list: Quote | null = null

  if (discount > 0) {
    list = quoteImageWithFallback({
      preset,
      binding,
      ctx,
      lines: fields.listLines,
      skus: fields.listSkus,
    }).quote
  }

  const learnedUsd = imageLearnedUsd({ preset, input, records, quote, rateStamp })

  if (!isNil(learnedUsd)) {
    return {
      estimatedUsd: learnedUsd,
      priceSource: quote.source,
      rateStamp,
      quote: {
        usd: learnedUsd,
        listUsd: learnedUsd,
        discount: 0,
        perImageUsd: learnedUsd / Math.max(input.count, 1),
        unit: imageUnitOf(pricing),
        isApproximate: false,
        isLearned: true,
        reason: quote.reason ?? reason,
      },
    }
  }

  return {
    estimatedUsd: quote.total,
    priceSource: quote.source,
    rateStamp,
    quote: {
      usd: quote.total,
      listUsd: list?.total ?? quote.total,
      discount,
      perImageUsd: quote.perUnit,
      unit: imageUnitOf(pricing),
      isApproximate: quote.isApproximate && !isMockMode(),
      isLearned: false,
      reason: quote.reason ?? reason,
    },
  }
}

/**
 * Price of one image call, computed before the active cap lock.
 */
export async function priceImage(params: ImagePriceParams): Promise<ImagePrice> {
  const { preset, input, promptChars } = params
  const binding = primaryBinding(preset)
  const fields = await loadImageLive(preset)

  const pricing = await resolveRunPricing({
    presetId: preset.id,
    pricing: binding.pricing,
    seconds: 1,
  })

  const resolved = { ...binding, pricing }
  const ctx = imagePriceContext({ preset, input, promptChars })

  const result = quoteImageWithFallback({
    preset,
    binding: resolved,
    ctx,
    lines: fields.lines,
    skus: fields.skus,
  })

  const records = await listImages()
  let source: QuoteSource = 'fallback'

  if (!isNil(result.quote)) {
    source = result.quote.source
  } else if (fields.live?.source === 'live') {
    source = 'live'
  }

  const rateStamp = imageRateStamp({ pricing, fields, source })

  if (isNil(result.quote)) {
    return missingImagePrice({
      preset,
      input,
      pricing,
      fields,
      reason: result.reason,
      records,
      rateStamp,
    })
  }

  return pricedImage({
    preset,
    input,
    pricing,
    binding: resolved,
    ctx,
    fields,
    quote: result.quote,
    reason: result.reason,
    records,
    rateStamp,
  })
}

interface CustomImagePriceParams {
  endpoint: CustomEndpoint
  preset: ImagePreset
  count: number
}

/**
 * A custom image bills one run per provider call, not per output.
 * Null when the model has no run price.
 */
export function customImagePrice(params: CustomImagePriceParams): number | null {
  const { endpoint, preset, count } = params
  const runPrice = resolveCustomRunPrice({ endpoint, preset, duration: 1 })

  if (isNil(runPrice)) {
    return null
  }

  return runPrice * planImageCalls(count, preset).length
}

/**
 * `custom.<endpointId>.<modelId>` is the only link from preset to endpoint.
 */
export async function customEndpointOrNull(presetId: string): Promise<CustomEndpoint | null> {
  const endpointId = endpointIdFromPresetId(presetId)

  if (isNil(endpointId)) {
    return null
  }

  const endpoint = await getEndpoint(endpointId)

  if (isNil(endpoint)) {
    throw new HttpError(409, 'Endpoint removed')
  }

  return endpoint
}
