import { isNil } from 'lodash-es'

import type { VideoPreset } from '../presets/video/types'
import type { PriceBillable, PriceDims, PriceLine, PriceLineUnit } from './line-types'
import { warnMissingPriceLine } from './lines-warn'
import type { BillingCriteria, VideoBillingModel } from './types'
import type { VideoQuoteContext } from './video-context'

export interface SelectedVideoLine {
  line: PriceLine | null
  reason: string | null
}

interface DimCheckParams {
  dims: PriceDims
  ctx: VideoQuoteContext
  criteria: BillingCriteria
}

interface LineMatchParams {
  line: PriceLine
  ctx: VideoQuoteContext
  criteria: BillingCriteria
}

interface SelectLineParams {
  lines: readonly PriceLine[]
  billable: PriceBillable
  unit: PriceLineUnit
  ctx: VideoQuoteContext
  criteria: BillingCriteria
}

export interface SelectContextLineParams {
  preset: VideoPreset
  ctx: VideoQuoteContext
  billing: VideoBillingModel
  lines: readonly PriceLine[]
  billable: PriceBillable
  unit: PriceLineUnit
}

interface MissingReasonParams {
  presetId: string
  billable: PriceBillable
  unit: PriceLineUnit
  ctx: VideoQuoteContext
  criteria: BillingCriteria
}

export function hasReferenceImage(ctx: VideoQuoteContext): boolean {
  return ctx.referenceImages > 0
}

function hasVideoInput(ctx: VideoQuoteContext): boolean {
  return ctx.hasVideoInput || ctx.referenceSeconds > 0
}

function matchesResolution(params: DimCheckParams): boolean {
  const { dims, ctx, criteria } = params

  if (!criteria.usesResolution || isNil(dims.resolution)) {
    return true
  }

  return dims.resolution.toLowerCase() === ctx.resolution.toLowerCase()
}

function matchesQuality(params: DimCheckParams): boolean {
  const { dims, ctx, criteria } = params

  if (!criteria.usesQuality || isNil(dims.quality)) {
    return true
  }

  if (isNil(ctx.quality)) {
    return false
  }

  return dims.quality.toLowerCase() === ctx.quality.toLowerCase()
}

function matchesAudio(params: DimCheckParams): boolean {
  const { dims, ctx, criteria } = params

  if (!criteria.usesAudio || isNil(dims.audio)) {
    return true
  }

  return dims.audio === ctx.audio
}

function matchesVideoInput(params: DimCheckParams): boolean {
  const { dims, ctx, criteria } = params

  if (!criteria.usesVideoInput || isNil(dims.videoInput)) {
    return true
  }

  return dims.videoInput === hasVideoInput(ctx)
}

function matchesDims(params: LineMatchParams): boolean {
  const check: DimCheckParams = {
    dims: params.line.dims,
    ctx: params.ctx,
    criteria: params.criteria,
  }

  return (
    matchesResolution(check) &&
    matchesQuality(check) &&
    matchesAudio(check) &&
    matchesVideoInput(check)
  )
}

function specificityOf(params: LineMatchParams): number {
  const { dims } = params.line
  const { criteria } = params
  let score = 0

  if (criteria.usesResolution && !isNil(dims.resolution)) {
    score += 4
  }

  if (criteria.usesQuality && !isNil(dims.quality)) {
    score += 2
  }

  if (criteria.usesVideoInput && !isNil(dims.videoInput)) {
    score += 2
  }

  if (criteria.usesAudio && !isNil(dims.audio)) {
    score += 1
  }

  return score
}

function selectLine(params: SelectLineParams): PriceLine | null {
  const { lines, billable, unit, ctx, criteria } = params
  let picked: PriceLine | null = null
  let pickedScore = -1

  for (const line of lines) {
    const match: LineMatchParams = { line, ctx, criteria }

    if (line.billable === billable && line.unit === unit && matchesDims(match)) {
      const score = specificityOf(match)

      if (score > pickedScore) {
        picked = line
        pickedScore = score
      }
    }
  }

  return picked
}

function missingReason(params: MissingReasonParams): string {
  const { presetId, billable, unit, ctx, criteria } = params
  const videoInput = String(hasVideoInput(ctx))

  return [
    presetId,
    billable,
    unit,
    `resolution=${ctx.resolution.toLowerCase()}`,
    `quality=${ctx.quality ?? 'auto'}`,
    `audio=${String(ctx.audio)}`,
    `videoInput=${videoInput}`,
    `criteria=${String(criteria.usesResolution)}/${String(criteria.usesQuality)}/${String(criteria.usesAudio)}/${String(criteria.usesVideoInput)}`,
  ].join(' ')
}

export function selectContextLine(params: SelectContextLineParams): SelectedVideoLine {
  const { preset, ctx, billing, lines, billable, unit } = params
  const line = selectLine({ lines, billable, unit, ctx, criteria: billing.criteria })

  if (!isNil(line)) {
    return { line, reason: null }
  }

  const reason = missingReason({
    presetId: preset.id,
    billable,
    unit,
    ctx,
    criteria: billing.criteria,
  })

  warnMissingPriceLine(reason)

  return { line: null, reason }
}

/**
 * Least a run costs, or zero when the provider lists no minimum.
 */
export function runMinimumOf(lines: readonly PriceLine[]): number {
  const minimum = lines.find((line) => {
    return line.billable === 'run_minimum'
  })

  return minimum?.rateUsd ?? 0
}
