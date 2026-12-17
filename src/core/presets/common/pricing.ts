import type { PricingConfig, ResolutionTiers, SkuRule, SkuTable } from '../../pricing/types'

interface PricingOptions {
  referenceVideoFactor?: number
  minBillableSec?: number
}

/** Fixed per-second USD rate keyed by resolution. */
export const perSecondPricing = (
  fallback: SkuTable,
  { referenceVideoFactor = 0, minBillableSec = 5 }: PricingOptions = {},
): PricingConfig => {
  return {
    formula: 'perSecond',
    skuRules: [{ when: {}, key: 'duration_seconds_{resolution}' }],
    fallback,
    // Wan bills a 5 second floor regardless of the requested duration.
    minBillableSec,
    referenceVideoFactor,
  }
}

interface VideoTokenPricingParams extends PricingOptions {
  skuRules: readonly SkuRule[]
  tiers?: ResolutionTiers
  fallback: SkuTable
}

/** Video token cost per pixel-second at the provider's frame rate. */
export const videoTokenPricing = (params: VideoTokenPricingParams): PricingConfig => {
  const { skuRules, tiers = {}, fallback, minBillableSec = 0, referenceVideoFactor = 0 } = params

  return {
    formula: 'videoTokens',
    fps: 24,
    skuRules,
    tiers,
    fallback,
    minBillableSec,
    referenceVideoFactor,
  }
}
