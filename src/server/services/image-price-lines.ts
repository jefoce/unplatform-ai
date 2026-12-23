import 'server-only'

import { isNil } from 'lodash-es'

import { primaryBinding } from '@/core/presets/common/bindings'
import { isCustomPresetId } from '@/core/presets/custom'
import type { ImagePreset } from '@/core/presets/image/types'
import type { PriceLine } from '@/core/pricing/line-types'
import { parseImagePricingSkus } from '@/core/pricing/lines'
import { rateStampOf } from '@/core/pricing/rate-stamp'
import type { PricingConfig, QuoteSource, SkuTable } from '@/core/pricing/types'

import { type LivePricing, loadLivePricing } from '../pricing/live'

export interface LiveImageFields {
  live: LivePricing | null
  skus?: SkuTable
  lines?: readonly PriceLine[]
  listSkus?: SkuTable
  listLines?: readonly PriceLine[]
}

export async function loadImageLive(preset: ImagePreset): Promise<LiveImageFields> {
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

interface ImageRateStampParams {
  pricing: PricingConfig
  fields: LiveImageFields
  source: QuoteSource
}

export function imageRateStamp(params: ImageRateStampParams): string | null {
  const { pricing, fields, source } = params

  if (source === 'live') {
    if (!isNil(fields.lines)) {
      return rateStampOf(fields.lines)
    }

    if (!isNil(fields.skus)) {
      return rateStampOf(parseImagePricingSkus(fields.skus).lines)
    }

    return null
  }

  return rateStampOf(parseImagePricingSkus(pricing.fallback).lines)
}
