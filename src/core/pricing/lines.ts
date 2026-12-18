import type { ProviderBinding } from '../presets/common/binding'
import type { VideoPreset } from '../presets/video/types'
import {
  PRICE_BILLABLES as LINE_BILLABLES,
  PRICE_UNITS as LINE_UNITS,
  type PriceDims as LineDims,
  type PriceLine as LinePrice,
  type PriceLinesResult as LineResult,
} from './line-types'
import { parseImagePricingLinesLines, parseImagePricingSkusLines } from './lines-image'
import { parseVideoPricingSkusLines } from './lines-video'
import type { QuoteSource } from './types'
import {
  type LineQuoteResult as QuoteLineResult,
  quoteVideoLinesInternal,
} from './video-calculator'
import type { VideoQuoteContext } from './video-context'

export const PRICE_BILLABLES = LINE_BILLABLES

export type PriceBillable = (typeof PRICE_BILLABLES)[number]

export const PRICE_UNITS = LINE_UNITS

export type PriceLineUnit = (typeof PRICE_UNITS)[number]

export interface PriceDims extends LineDims {
  resolution?: string
}

export interface PriceLine extends LinePrice {
  sourceKey?: string
}

export interface PriceLinesResult extends LineResult {
  unknownKeys: string[]
}

export interface LineQuoteResult extends QuoteLineResult {
  reason: string | null
}

export interface VideoLinesQuoteParams {
  preset: VideoPreset
  binding: ProviderBinding
  ctx: VideoQuoteContext
  lines: readonly PriceLine[]
  source: QuoteSource
}

/**
 * Parses video `pricing_skus` keys into normalized price lines.
 */
export function parseVideoPricingSkus(skus: Record<string, unknown>): PriceLinesResult {
  return parseVideoPricingSkusLines(skus)
}

/**
 * Parses one image endpoint's `pricing` entries into normalized price lines.
 */
export function parseImagePricingLines(pricing: readonly unknown[]): PriceLinesResult {
  return parseImagePricingLinesLines(pricing)
}

/**
 * Parses provider-keyed image fallback rates into normalized price lines.
 */
export function parseImagePricingSkus(skus: Record<string, unknown>): PriceLinesResult {
  return parseImagePricingSkusLines(skus)
}

/**
 * Live-line calculator entry for a video context.
 */
export function quoteVideoLines(params: VideoLinesQuoteParams): LineQuoteResult {
  return quoteVideoLinesInternal(params)
}
