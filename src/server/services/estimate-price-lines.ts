import 'server-only'

import { isNil } from 'lodash-es'

import type { PriceLine } from '@/core/pricing/line-types'
import { parseVideoPricingSkus } from '@/core/pricing/lines'
import { rateStampOf } from '@/core/pricing/rate-stamp'
import type { PricingConfig, QuoteSource, SkuTable } from '@/core/pricing/types'

import type { LivePricing } from '../pricing/live'

interface LiveQuoteLinesParams {
  live: LivePricing | null
  isList: boolean
}

export interface LiveQuoteLines {
  lines?: readonly PriceLine[]
  skus?: SkuTable
}

export function liveQuoteLines(params: LiveQuoteLinesParams): LiveQuoteLines {
  const { live, isList } = params

  if (isNil(live) || live.source !== 'live') {
    return {}
  }

  let lines: readonly PriceLine[] | undefined
  let skus: SkuTable

  if (isList) {
    lines = live.listLines
    skus = live.listSkus
  } else {
    lines = live.lines
    skus = live.skus
  }

  if (!isNil(lines)) {
    return { lines }
  }

  return { skus }
}

interface VideoRateStampParams {
  pricing: PricingConfig
  live: LivePricing | null
  source: QuoteSource
}

export function videoRateStamp(params: VideoRateStampParams): string | null {
  const { pricing, live, source } = params

  if (source === 'live' && !isNil(live) && live.source === 'live') {
    if (!isNil(live.lines)) {
      return rateStampOf(live.lines)
    }

    return rateStampOf(parseVideoPricingSkus(live.skus).lines)
  }

  return rateStampOf(parseVideoPricingSkus(pricing.fallback).lines)
}
