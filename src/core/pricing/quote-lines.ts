import { isNil } from 'lodash-es'

import type { BindingBase } from '../presets/common/binding'
import type { PriceLine } from './line-types'
import { parseImagePricingSkus, parseVideoPricingSkus } from './lines'
import type { QuoteSource, SkuTable } from './types'

export interface LineSourceParams {
  binding: BindingBase
  skus?: SkuTable
  lines?: readonly PriceLine[]
}

export interface LineSource {
  lines: readonly PriceLine[]
  source: QuoteSource
}

export function videoLineSource(params: LineSourceParams): LineSource {
  if (!isNil(params.lines)) {
    return { lines: params.lines, source: 'live' }
  }

  if (!isNil(params.skus)) {
    return { lines: parseVideoPricingSkus(params.skus).lines, source: 'live' }
  }

  return {
    lines: parseVideoPricingSkus(params.binding.pricing.fallback).lines,
    source: 'fallback',
  }
}

export function imageLineSource(params: LineSourceParams): LineSource {
  if (!isNil(params.lines)) {
    return { lines: params.lines, source: 'live' }
  }

  if (!isNil(params.skus)) {
    return { lines: parseImagePricingSkus(params.skus).lines, source: 'live' }
  }

  return {
    lines: parseImagePricingSkus(params.binding.pricing.fallback).lines,
    source: 'fallback',
  }
}
