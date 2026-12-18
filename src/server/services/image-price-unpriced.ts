import 'server-only'

import { imageUnitOf } from '@/core/pricing/quote'
import type { PricingConfig } from '@/core/pricing/types'

import type { ImagePrice } from './image-price-types'

interface UnknownLinePriceParams {
  pricing: PricingConfig
  reason: string
}

export function unknownLinePrice(params: UnknownLinePriceParams): ImagePrice {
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
