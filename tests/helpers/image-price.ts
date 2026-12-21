import type { PriceQuote } from '@/core/pricing/types'

export const STUB_IMAGE_PRICE = {
  estimatedUsd: 0,
  priceSource: 'fallback' as const,
  rateStamp: null,
  quote: {
    usd: 0,
    listUsd: null,
    discount: 0,
    perImageUsd: 0,
    unit: 'image',
    isApproximate: false,
    isLearned: false,
  } satisfies PriceQuote,
}
