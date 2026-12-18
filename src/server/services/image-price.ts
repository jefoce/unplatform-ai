import 'server-only'

import { isNil } from 'lodash-es'

import { planImageCalls } from '@/core/plan-image-calls'
import type { BindingBase } from '@/core/presets/common/binding'
import { primaryBinding } from '@/core/presets/common/bindings'
import { endpointIdFromPresetId, isCustomPresetId } from '@/core/presets/custom'
import type { ImagePreset } from '@/core/presets/image/types'
import { imagePriceContext } from '@/core/pricing/image-context'
import { lastActualImagePrice } from '@/core/pricing/learned'
import type { PriceLine } from '@/core/pricing/line-types'
import {
  type ImageQuoteContext,
  imageUnitOf,
  learnedImageQuote,
  unknownMaskQuote,
} from '@/core/pricing/quote'
import { quoteImageWithFallback } from '@/core/pricing/quote-fallback'
import type { PriceQuote, PricingConfig, Quote, SkuTable } from '@/core/pricing/types'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ImageCost, ImageGenerationInput } from '@/core/schemas/image-record'

import { HttpError } from '../errors'
import { resolveRunPricing } from '../pricing/endpoints'
import { type LivePricing, loadLivePricing } from '../pricing/live'
import { getEndpoint } from '../providers/custom/endpoint-source'
import { resolveCustomRunPrice } from '../providers/custom/pricing'
import { listImages } from '../repos/images'

interface ImagePriceParams {
  preset: ImagePreset
  input: ImageGenerationInput
  promptChars?: number
}

export interface ImagePrice extends Pick<ImageCost, 'priceSource'> {
  estimatedUsd: number | null
  quote: PriceQuote
}

interface MaskUnknownPriceParams {
  pricing: PricingConfig
  hasMask: boolean
}

interface UnknownLinePriceParams {
  pricing: PricingConfig
  reason: string
}

function unknownLinePrice(params: UnknownLinePriceParams): ImagePrice {
  const { pricing, reason } = params

  return {
    estimatedUsd: null,
    priceSource: 'unknown',
    quote: {
      usd: null,
      listUsd: null,
      discount: 0,
      perImageUsd: null,
      unit: imageUnitOf(pricing),
      isApproximate: false,
      isLearned: false,
      reason,
    },
  }
}

/**
 * Unknown price for a mask run, or the 400 an unpriced preset still throws.
 */
function maskUnknownPriceOrThrow(params: MaskUnknownPriceParams): ImagePrice {
  const { pricing, hasMask } = params

  if (pricing.isMaskPriceUnknown !== true || !hasMask) {
    // A preset without a matching output line cannot be priced.
    throw new HttpError(400, 'This model cannot be priced')
  }

  return { estimatedUsd: null, priceSource: 'unknown', quote: unknownMaskQuote(pricing) }
}

interface UnpricedImagePriceParams {
  preset: ImagePreset
  input: ImageGenerationInput
  pricing: PricingConfig
  hasMask: boolean
}

async function unpricedImagePrice(params: UnpricedImagePriceParams): Promise<ImagePrice> {
  const { preset, input, pricing, hasMask } = params
  const records = await listImages()
  const actualUsd = lastActualImagePrice({ preset, input, records })

  if (isNil(actualUsd)) {
    return maskUnknownPriceOrThrow({ pricing, hasMask })
  }

  return {
    estimatedUsd: actualUsd,
    priceSource: 'fallback',
    quote: learnedImageQuote({ pricing, actualUsd, count: input.count }),
  }
}

/**
 * Price of one image call, computed before the active cap lock.
 */
interface LiveImageFields {
  live: LivePricing | null
  skus?: SkuTable
  lines?: readonly PriceLine[]
  listSkus?: SkuTable
  listLines?: readonly PriceLine[]
}

async function loadImageLive(preset: ImagePreset): Promise<LiveImageFields> {
  if (isCustomPresetId(preset.id)) {
    return { live: null }
  }

  const binding = primaryBinding(preset)

  const live = await loadLivePricing({
    provider: binding.provider,
    kind: 'image',
    modelId: binding.modelId,
    fallback: binding.pricing.fallback,
    presetId: preset.id,
  })

  if (live.source !== 'live') {
    return { live }
  }

  return {
    live,
    skus: live.skus,
    lines: live.lines,
    listSkus: live.listSkus,
    listLines: live.listLines,
  }
}

interface MissingImagePriceParams {
  preset: ImagePreset
  input: ImageGenerationInput
  pricing: PricingConfig
  ctx: ImageQuoteContext
  fields: LiveImageFields
  reason: string | null
}

async function missingImagePrice(params: MissingImagePriceParams): Promise<ImagePrice> {
  const { preset, input, pricing, ctx, fields, reason } = params

  if (
    (pricing.isMaskPriceUnknown !== true || ctx.hasMask !== true) &&
    !isNil(pricing.billing) &&
    fields.live?.source === 'live' &&
    !isNil(fields.lines)
  ) {
    return unknownLinePrice({
      pricing,
      reason: reason ?? `missing live pricing line for ${preset.id}`,
    })
  }

  return unpricedImagePrice({
    preset,
    input,
    pricing,
    hasMask: ctx.hasMask === true,
  })
}

interface PricedImageParams {
  preset: ImagePreset
  pricing: PricingConfig
  binding: BindingBase
  ctx: ImageQuoteContext
  fields: LiveImageFields
  quote: Quote
  reason: string | null
}

function pricedImage(params: PricedImageParams): ImagePrice {
  const { preset, pricing, binding, ctx, fields, quote, reason } = params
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

  return {
    estimatedUsd: quote.total,
    priceSource: quote.source,
    quote: {
      usd: quote.total,
      listUsd: list?.total ?? quote.total,
      discount,
      perImageUsd: quote.perUnit,
      unit: imageUnitOf(pricing),
      isApproximate: quote.isApproximate,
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

  if (isNil(result.quote)) {
    return missingImagePrice({
      preset,
      input,
      pricing,
      ctx,
      fields,
      reason: result.reason,
    })
  }

  return pricedImage({
    preset,
    pricing,
    binding: resolved,
    ctx,
    fields,
    quote: result.quote,
    reason: result.reason,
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
