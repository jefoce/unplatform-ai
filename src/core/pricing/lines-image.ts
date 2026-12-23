import { isEmpty, isNil } from 'lodash-es'
import { z } from 'zod'

import { isKeyOf, isNonEmptyString, isOneOf, isRecord } from '../guards'
import {
  PRICE_UNITS,
  type PriceBillable,
  type PriceDims,
  type PriceLine,
  type PriceLinesResult,
  type PriceLineUnit,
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

const CostValueSchema = z.union([z.number(), z.string().trim().min(1)])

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

interface ImageKeyParts {
  billable: PriceBillable
  unit: PriceLineUnit
  variant: string
}

interface UnitParts {
  unit: PriceLineUnit
  variant: string
}

function unitPartsOf(rest: string): UnitParts | null {
  for (const unit of PRICE_UNITS) {
    const suffix = `_${unit}`

    if (!rest.endsWith(suffix)) {
      continue
    }

    const variant = rest.slice(0, -suffix.length)

    if (!isNonEmptyString(variant)) {
      return null
    }

    return { unit, variant }
  }

  return null
}

function imageKeyPartsOf(key: string): ImageKeyParts | null {
  for (const rawBillable of Object.keys(IMAGE_BILLABLE_MAP)) {
    if (!isKeyOf(IMAGE_BILLABLE_MAP, rawBillable)) {
      continue
    }

    const prefix = `${rawBillable}_`

    if (!key.startsWith(prefix)) {
      continue
    }

    const parts = unitPartsOf(key.slice(prefix.length))

    if (isNil(parts)) {
      return null
    }

    return { billable: IMAGE_BILLABLE_MAP[rawBillable], unit: parts.unit, variant: parts.variant }
  }

  return null
}

function imageLineRate(value: unknown): number | null {
  const parsed = CostValueSchema.safeParse(value)

  if (!parsed.success) {
    return null
  }

  const numeric = Number(parsed.data)

  if (!Number.isFinite(numeric) || numeric < 0) {
    return null
  }

  return numeric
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

export function parseImagePricingSkusLines(skus: Record<string, unknown>): PriceLinesResult {
  const lines: PriceLine[] = []
  const unknownKeys: string[] = []

  for (const [key, value] of Object.entries(skus)) {
    const parts = imageKeyPartsOf(key)
    const cost = imageLineRate(value)
    let dims: PriceDims | null = null

    if (!isNil(parts)) {
      dims = imageDimsOf(parts.variant)
    }

    if (isNil(parts) || isNil(cost) || isNil(dims)) {
      unknownKeys.push(key)
      warnUnknownKey(key)
    } else {
      lines.push({
        billable: parts.billable,
        unit: parts.unit,
        rateUsd: cost,
        dims,
        sourceKey: key,
      })
    }
  }

  return { lines, unknownKeys }
}
