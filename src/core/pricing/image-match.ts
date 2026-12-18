import { isNil } from 'lodash-es'

import { parseAspect } from '../media/geometry'
import type { ImagePreset, ImageQuality } from '../presets/image/types'
import type { PriceBillable, PriceDims, PriceLine, PriceLineUnit } from './line-types'
import { warnMissingPriceLine } from './lines-warn'
import type { AspectBucket, BillingCriteria, ImageBillingModel } from './types'

export interface ImageLineContext {
  count: number
  calls: number
  aspectRatio: string
  resolution: string | null
  quality: ImageQuality | null
  background: string | null
  references: number
  hasMask?: boolean
  promptChars: number
}

export interface ImageQualityParams {
  preset: ImagePreset
  billing: ImageBillingModel
  ctx: ImageLineContext
}

export interface SelectImageLineParams {
  preset: ImagePreset
  ctx: ImageLineContext
  billing: ImageBillingModel
  lines: readonly PriceLine[]
  billable: PriceBillable
  unit: PriceLineUnit
}

interface DimCheckParams {
  dims: PriceDims
  criteria: BillingCriteria
  ctx: ImageLineContext
  quality: string | null
}

interface MissingLineParams {
  preset: ImagePreset
  ctx: ImageLineContext
  billable: PriceBillable
  unit: PriceLineUnit
}

const TOKEN_CRITERIA = {
  usesResolution: false,
  usesQuality: false,
  usesAudio: false,
  usesVideoInput: false,
} as const satisfies BillingCriteria

export function imageEffectiveQuality(params: ImageQualityParams): string | null {
  const { preset, billing, ctx } = params

  if (billing.kind === 'imagePerImage' && !isNil(ctx.resolution)) {
    const tier = billing.qualityByResolution[ctx.resolution]

    if (!isNil(tier)) {
      return tier
    }
  }

  return ctx.quality ?? preset.defaultQuality ?? null
}

export function resolvedAspectOf(preset: ImagePreset, aspect: string): string {
  if (aspect !== 'auto') {
    return aspect
  }

  if (preset.defaultAspectRatio !== 'auto') {
    return preset.defaultAspectRatio
  }

  return preset.autoAspectRatio ?? '1:1'
}

export function aspectBucketOf(aspect: string): AspectBucket | null {
  const sides = parseAspect(aspect)

  if (isNil(sides)) {
    return null
  }

  const [width, height] = sides

  if (width === height) {
    return 'square'
  }

  if (width > height) {
    return 'wide'
  }

  return 'tall'
}

export function aspectPixelRatio(preset: ImagePreset, aspect: string): number {
  const sides = parseAspect(resolvedAspectOf(preset, aspect))

  if (isNil(sides)) {
    return 1
  }

  const [width, height] = sides
  const long = Math.max(width, height)
  const short = Math.min(width, height)

  if (long <= 0) {
    return 1
  }

  // Relative to a 1024 square, keeping the long side at 1024: area is short / long.
  return short / long
}

function matchesResolution(params: DimCheckParams): boolean {
  const { dims, criteria, ctx } = params

  if (!criteria.usesResolution || isNil(dims.resolution)) {
    return true
  }

  if (isNil(ctx.resolution)) {
    return false
  }

  return dims.resolution.toLowerCase() === ctx.resolution.toLowerCase()
}

function matchesQuality(params: DimCheckParams): boolean {
  const { dims, criteria, quality } = params

  if (!criteria.usesQuality || isNil(dims.quality)) {
    return true
  }

  if (isNil(quality)) {
    return false
  }

  return dims.quality.toLowerCase() === quality.toLowerCase()
}

interface SpecificityParams {
  dims: PriceDims
  criteria: BillingCriteria
}

function specificityOf(params: SpecificityParams): number {
  const { dims, criteria } = params
  let score = 0

  if (criteria.usesResolution && !isNil(dims.resolution)) {
    score += 2
  }

  if (criteria.usesQuality && !isNil(dims.quality)) {
    score += 2
  }

  return score
}

export function selectImageLine(params: SelectImageLineParams): PriceLine | null {
  const { preset, ctx, billing, lines, billable, unit } = params
  const quality = imageEffectiveQuality({ preset, billing, ctx })
  const criteria = billing.kind === 'imagePerImage' ? billing.criteria : TOKEN_CRITERIA
  let picked: PriceLine | null = null
  let pickedScore = -1

  for (const line of lines) {
    if (line.billable !== billable || line.unit !== unit) {
      continue
    }

    const dimCheck: DimCheckParams = { dims: line.dims, criteria, ctx, quality }

    if (!matchesResolution(dimCheck) || !matchesQuality(dimCheck)) {
      continue
    }

    const score = specificityOf({ dims: line.dims, criteria })

    if (score > pickedScore) {
      picked = line
      pickedScore = score
    }
  }

  return picked
}

export function imageMissingLine(params: MissingLineParams): string {
  const { preset, ctx, billable, unit } = params
  const reason = `missing ${billable} ${unit} line for ${preset.id} resolution=${ctx.resolution ?? 'default'} quality=${ctx.quality ?? 'auto'} aspect=${ctx.aspectRatio}`

  warnMissingPriceLine(reason)

  return reason
}
