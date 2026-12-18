import type {
  BilledPricingConfig,
  BillingModel,
  ResolutionTiers,
  SkuTable,
} from '../../pricing/types'

interface PricingOptions {
  referenceVideoFactor?: number
  minBillableSec?: number
  billing: BillingModel
}

/** Fixed per-second USD rate keyed by resolution. */
export const perSecondPricing = (
  fallback: SkuTable,
  params: PricingOptions,
): BilledPricingConfig => {
  const { referenceVideoFactor = 0, minBillableSec = 5, billing } = params

  return {
    fallback,
    billing,
    // Wan bills a 5 second floor regardless of the requested duration.
    minBillableSec,
    referenceVideoFactor,
  }
}

interface VideoTokenPricingParams extends PricingOptions {
  tiers?: ResolutionTiers
  fallback: SkuTable
}

/** Video token cost per pixel-second at the provider's frame rate. */
export const videoTokenPricing = (params: VideoTokenPricingParams): BilledPricingConfig => {
  const { tiers = {}, fallback, billing, minBillableSec = 0, referenceVideoFactor = 0 } = params

  return {
    fps: 24,
    tiers,
    fallback,
    billing,
    minBillableSec,
    referenceVideoFactor,
  }
}
