import { isNil } from 'lodash-es'

import type { PriceLine } from './line-types'
import type { PricingInfo, SkuTable } from './types'

export interface LiveQuoteInput {
  skus?: SkuTable
  lines?: readonly PriceLine[]
  isLive: boolean
}

/**
 * Live catalog overrides for a quote, empty when the entry is not live.
 */
export function liveQuoteInput(pricing?: PricingInfo | null): LiveQuoteInput {
  if (isNil(pricing) || pricing.source !== 'live') {
    return { isLive: false }
  }

  return { skus: pricing.skus, lines: pricing.lines, isLive: true }
}
