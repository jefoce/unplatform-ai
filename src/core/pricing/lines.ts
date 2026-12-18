import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import { isKeyOf, isNonEmptyString, isOneOf, isRecord } from '../guards'
import type { BindingBase, ProviderBinding } from '../presets/common/binding'
import type { ImagePreset } from '../presets/image/types'
import type { VideoPreset } from '../presets/video/types'
import { parseVideoPricingSkusLines } from './lines-video'
import { warnUnknownKey } from './lines-warn'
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

const ImageLineSchema = z
  .object({
    billable: z.string(),
    unit: z.string(),
    cost_usd: z.number(),
    variant: z.string().nullish(),
  })
  .loose()

const IMAGE_RESOLUTION_PATTERN = /^(?:[0-9]+(?:\.[0-9]+)?k|[0-9]+)$/u
const IMAGE_VARIANT_PATTERN = /^(low|medium|high|ultra|xhigh|max|auto)_(.+)$/u

const IMAGE_BILLABLE_MAP = {
  output_image: 'output',
  input_image: 'input_image',
  input_text: 'input_text',
} as const satisfies Record<string, PriceBillable>

const IMAGE_VARIANT_QUALITIES = {
  high_resolution: 'high',
  ultra_high_resolution: 'ultra',
} as const

function normalizedImageResolution(rawResolution: string): string | null {
  const lower = rawResolution.toLowerCase()

  if (!IMAGE_RESOLUTION_PATTERN.test(lower)) {
    return null
  }

  return lower
}

function qualityResolutionDims(lower: string): PriceDims | null {
  const match = IMAGE_VARIANT_PATTERN.exec(lower)

  if (isNil(match)) {
    return null
  }

  const [, quality, rawResolution] = match

  if (isNil(quality) || isNil(rawResolution)) {
    return null
  }

  const resolution = normalizedImageResolution(rawResolution)

  if (isNil(resolution)) {
    return null
  }

  return { quality, resolution }
}

function imageVariantDims(lower: string): PriceDims | null {
  const resolution = normalizedImageResolution(lower)

  if (!isNil(resolution)) {
    return { resolution }
  }

  return qualityResolutionDims(lower)
}

function imageDimsOf(variant: string | null | undefined): PriceDims | null {
  if (isNil(variant)) {
    return {}
  }

  const lower = variant.toLowerCase()

  if (isEmpty(lower) || lower === 'base') {
    return {}
  }

  if (isKeyOf(IMAGE_VARIANT_QUALITIES, lower)) {
    return { quality: IMAGE_VARIANT_QUALITIES[lower] }
  }

  return imageVariantDims(lower)
}

function imageLineLabel(raw: unknown): string {
  if (!isRecord(raw)) {
    return String(raw)
  }

  let billable = 'unknown_billable'
  let unit = 'unknown_unit'
  let variant = 'base'

  if (isNonEmptyString(raw.billable)) {
    billable = raw.billable
  }

  if (isNonEmptyString(raw.unit)) {
    unit = raw.unit
  }

  if (isNonEmptyString(raw.variant)) {
    variant = raw.variant
  }

  return `${billable}_${variant}_${unit}`
}

function parseImageLine(raw: unknown): PriceLine | null {
  const parsed = ImageLineSchema.safeParse(raw)

  if (!parsed.success) {
    return null
  }

  const line = parsed.data

  if (!Number.isFinite(line.cost_usd) || line.cost_usd < 0) {
    return null
  }

  if (!isKeyOf(IMAGE_BILLABLE_MAP, line.billable)) {
    return null
  }

  if (!isOneOf(PRICE_UNITS, line.unit)) {
    return null
  }

  const dims = imageDimsOf(line.variant)

  if (isNil(dims)) {
    return null
  }

  return {
    billable: IMAGE_BILLABLE_MAP[line.billable],
    unit: line.unit,
    rateUsd: line.cost_usd,
    dims,
    sourceKey: imageLineLabel(raw),
  }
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
  const lines: PriceLine[] = []
  const unknownKeys: string[] = []

  for (const raw of pricing) {
    const line = parseImageLine(raw)

    if (isNil(line)) {
      const key = imageLineLabel(raw)

      unknownKeys.push(key)
      warnUnknownKey(key)
    } else {
      lines.push(line)
    }
  }

  return { lines, unknownKeys }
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
