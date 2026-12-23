import 'server-only'

import { imageUnitOf } from '@/core/pricing/quote'
import type { PricingConfig } from '@/core/pricing/types'

import type { ImagePrice } from './image-price-types'

interface UnknownLinePriceParams {
  pricing: PricingConfig
  reason: string
  rateStamp: string | null
}

export function unknownLinePrice(params: UnknownLinePriceParams): ImagePrice {
  const { pricing, reason, rateStamp } = params

  return {
    estimatedUsd: null,
    priceSource: 'unknown',
    rateStamp,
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
