import 'server-only'

import { isNil } from 'lodash-es'

import { planImageCalls } from '@/core/plan-image-calls'
import { primaryBinding } from '@/core/presets/common/bindings'
import { endpointIdFromPresetId, isCustomPresetId } from '@/core/presets/custom'
import type { ImagePreset } from '@/core/presets/image/types'
import { imagePriceContext } from '@/core/pricing/image-context'
import { lastActualImagePrice } from '@/core/pricing/learned'
import {
  imageUnitOf,
  learnedImageQuote,
  quoteWithFallback,
  unknownMaskQuote,
} from '@/core/pricing/quote'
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
export async function priceImage(params: ImagePriceParams): Promise<ImagePrice> {
  const { preset, input, promptChars } = params
  const binding = primaryBinding(preset)
  let skus: SkuTable | undefined
  let live: LivePricing | null = null

  if (!isCustomPresetId(preset.id)) {
    live = await loadLivePricing({
      provider: binding.provider,
      kind: 'image',
      modelId: binding.modelId,
      fallback: binding.pricing.fallback,
      presetId: preset.id,
    })

    if (live.source === 'live') {
      skus = live.skus
    }
  }

  const pricing = await resolveRunPricing({
    presetId: preset.id,
    pricing: binding.pricing,
    seconds: 1,
  })

  const resolved = { ...binding, pricing }
  const ctx = imagePriceContext({ preset, input, promptChars })
  const result = quoteWithFallback({ preset, binding: resolved, ctx, skus })

  if (isNil(result)) {
    return unpricedImagePrice({
      preset,
      input,
      pricing,
      hasMask: ctx.hasMask === true,
    })
  }

  const discount = live?.discountPct ?? 0
  let list: Quote | null = null

  if (discount > 0) {
    list = quoteWithFallback({ preset, binding: resolved, ctx, skus: live?.listSkus })
  }

  return {
    estimatedUsd: result.total,
    priceSource: result.source,
    quote: {
      usd: result.total,
      listUsd: list?.total ?? result.total,
      discount,
      perImageUsd: result.perUnit,
      unit: imageUnitOf(pricing),
      isApproximate: result.isApproximate,
      isLearned: false,
    },
  }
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
