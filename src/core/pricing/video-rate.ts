import { isNil } from 'lodash-es'

import type { ProviderBinding } from '../presets/common/binding'
import { primaryBinding } from '../presets/common/bindings'
import type { VideoPreset } from '../presets/video/types'
import { perSecondRate, videoTokenRate } from './formulas'
import type { PriceLine } from './line-types'
import { parseVideoPricingSkus } from './lines'
import { isVideoBillingModel, type PricingConfig, type SkuTable } from './types'
import { videoRateFromLinesInternal } from './video-calculator'
import type { VideoQuoteContext } from './video-context'

export interface PricePerSecParams {
  preset: VideoPreset
  ctx: VideoQuoteContext
  binding?: ProviderBinding
  skus?: SkuTable
  lines?: readonly PriceLine[]
}

/**
 * Per-second rate in USD, or null when the SKU is missing.
 */
export function pricePerSec(params: PricePerSecParams): number | null {
  const { preset, ctx, skus, lines } = params
  const binding = params.binding ?? primaryBinding(preset)

  if (!isNil(binding.pricing.billing) && isVideoBillingModel(binding.pricing.billing)) {
    let sourceLines: readonly PriceLine[]

    if (!isNil(lines)) {
      sourceLines = lines
    } else if (isNil(skus)) {
      sourceLines = parseVideoPricingSkus(binding.pricing.fallback).lines
    } else {
      sourceLines = parseVideoPricingSkus(skus).lines
    }

    return videoRateFromLinesInternal({ preset, binding, ctx, lines: sourceLines }).rate
  }

  const table = skus ?? binding.pricing.fallback
  const base = { preset, pricing: binding.pricing, ctx, table }

  if (binding.pricing.formula === 'perSecond') {
    return perSecondRate(base)
  }

  return videoTokenRate(base)
}

/**
 * Token pricing bills from estimated tokens, so its rate and total are estimates.
 */
export function videoFormulaIsApproximate(pricing: PricingConfig): boolean {
  if (!isNil(pricing.billing) && isVideoBillingModel(pricing.billing)) {
    return pricing.billing.kind === 'videoTokens'
  }

  return pricing.formula === 'videoTokens'
}

/**
 * Live per-second rate, then the preset fallback when the live SKU cannot price it.
 * A live table that lacks the key leaves the label blank, so the fallback wins.
 */
export function pricePerSecWithFallback(params: PricePerSecParams): number | null {
  const live = pricePerSec(params)

  if (!isNil(live) || !isNil(params.lines) || isNil(params.skus)) {
    return live
  }

  return pricePerSec({ ...params, skus: undefined, lines: undefined })
}
