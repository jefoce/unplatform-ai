import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import { isKeyOf, isNonEmptyString, isOneOf, isRecord } from '../guards'
import {
  PRICE_UNITS,
  type PriceBillable,
  type PriceDims,
  type PriceLine,
  type PriceLinesResult,
} from './line-types'
import { warnUnknownKey } from './lines-warn'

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

  const resolution = normalizedImageResolution(lower)

  if (!isNil(resolution)) {
    return { resolution }
  }

  return qualityResolutionDims(lower)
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

function imageLineLabel(raw: unknown): string {
  if (!isRecord(raw)) {
    return String(raw)
  }

  let billable = 'unknown_billable'

  if (isNonEmptyString(raw.billable)) {
    billable = raw.billable
  }

  let unit = 'unknown_unit'

  if (isNonEmptyString(raw.unit)) {
    unit = raw.unit
  }

  let variant = 'base'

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

  const { billable, cost_usd: costUsd, unit, variant } = parsed.data

  if (!isKeyOf(IMAGE_BILLABLE_MAP, billable) || !isOneOf(PRICE_UNITS, unit)) {
    return null
  }

  const dims = imageDimsOf(variant)

  if (isNil(dims) || !Number.isFinite(costUsd) || costUsd < 0) {
    return null
  }

  return {
    billable: IMAGE_BILLABLE_MAP[billable],
    unit,
    rateUsd: costUsd,
    dims,
    sourceKey: `${billable}_${variant ?? 'base'}_${unit}`,
  }
}

export function parseImagePricingLinesLines(pricing: readonly unknown[]): PriceLinesResult {
  const lines: PriceLine[] = []
  const unknownKeys: string[] = []

  for (const raw of pricing) {
    const line = parseImageLine(raw)

    if (isNil(line)) {
      const label = imageLineLabel(raw)

      unknownKeys.push(label)
      warnUnknownKey(label)
    } else {
      lines.push(line)
    }
  }

  return { lines, unknownKeys }
}
