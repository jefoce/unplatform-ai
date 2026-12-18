import type { BindingBase, ProviderBinding } from '../presets/common/binding'
import type { ImagePreset } from '../presets/image/types'
import type { VideoPreset } from '../presets/video/types'
import type { ImageQuoteContext, VideoQuoteContext } from './quote'
import type { Quote } from './types'

export const PRICE_BILLABLES = [
  'output',
  'reference_output',
  'input_video',
  'input_image',
  'input_text',
  'reference_image',
  'run_minimum',
] as const

export type PriceBillable = (typeof PRICE_BILLABLES)[number]

export const PRICE_UNITS = ['second', 'image', 'token', 'megapixel_second', 'run'] as const

export type PriceLineUnit = (typeof PRICE_UNITS)[number]

export interface PriceDims {
  resolution?: string
  quality?: string
  audio?: boolean
  videoInput?: boolean
}

export interface PriceLine {
  billable: PriceBillable
  unit: PriceLineUnit
  rateUsd: number
  dims: PriceDims
  sourceKey?: string
}

export interface PriceLinesResult {
  lines: PriceLine[]
  unknownKeys: string[]
}

export interface VideoLineContext extends VideoQuoteContext {
  quality: string | null
  referenceImages: number
}

export interface LineQuoteResult {
  quote: Quote | null
  reason: string | null
}

export interface VideoLinesQuoteParams {
  preset: VideoPreset
  binding: ProviderBinding
  ctx: VideoLineContext
  lines: readonly PriceLine[]
}

export interface ImageLinesQuoteParams {
  preset: ImagePreset
  binding: BindingBase
  ctx: ImageQuoteContext
  lines: readonly PriceLine[]
}

/**
 * Parses video `pricing_skus` keys into normalized price lines.
 */
export function parseVideoPricingSkus(_skus: Record<string, unknown>): PriceLinesResult {
  return { lines: [], unknownKeys: [] }
}

/**
 * Parses one image endpoint's `pricing` entries into normalized price lines.
 */
export function parseImagePricingLines(_pricing: readonly unknown[]): PriceLinesResult {
  return { lines: [], unknownKeys: [] }
}

/**
 * Live-line calculator entry for a video context.
 */
export function quoteVideoLines(params: VideoLinesQuoteParams): LineQuoteResult {
  return { quote: null, reason: `pricing calculator not implemented for ${params.preset.id}` }
}

/**
 * Live-line calculator entry for an image context.
 */
export function quoteImageLines(params: ImageLinesQuoteParams): LineQuoteResult {
  return { quote: null, reason: `pricing calculator not implemented for ${params.preset.id}` }
}
