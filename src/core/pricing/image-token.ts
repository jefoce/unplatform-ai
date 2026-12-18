import { isNil, isNumber } from 'lodash-es'

import { isKeyOf } from '../guards'
import type { ImagePreset } from '../presets/image/types'
import {
  aspectBucketOf,
  aspectPixelRatio,
  type ImageLineContext,
  resolvedAspectOf,
} from './image-match'
import { matchesCondition } from './sku'
import type {
  ImageOutputTokenPlan,
  ImageTokenAnchorPlan,
  ImageTokenMeasuredPlan,
  ImageTokenRulePlan,
  SkuContext,
  TokenRule,
} from './types'

export interface TokenRuleParams {
  rules: readonly TokenRule[]
  preset: ImagePreset
  ctx: ImageLineContext
  quality: string | null
}

export interface OutputTokensParams {
  plan: ImageOutputTokenPlan
  preset: ImagePreset
  ctx: ImageLineContext
}

export interface OutputTokensResult {
  tokens: number | null
  reason: string | null
}

interface RulePlanParams {
  plan: ImageTokenRulePlan
  preset: ImagePreset
  ctx: ImageLineContext
}

interface AnchorPlanParams {
  plan: ImageTokenAnchorPlan
  preset: ImagePreset
  ctx: ImageLineContext
}

interface MeasuredPlanParams {
  plan: ImageTokenMeasuredPlan
  preset: ImagePreset
  ctx: ImageLineContext
}

interface RecordValueParams {
  record: Readonly<Record<string, number>>
  key: string
}

function recordValue(params: RecordValueParams): number | null {
  const { record, key } = params

  if (!isKeyOf(record, key)) {
    return null
  }

  const value = record[key]

  if (!isNumber(value) || !Number.isFinite(value)) {
    return null
  }

  return value
}

function tokenRuleOf(params: TokenRuleParams): TokenRule | null {
  const { rules, preset, ctx, quality } = params
  const aspect = aspectBucketOf(resolvedAspectOf(preset, ctx.aspectRatio))

  const skuContext: SkuContext = {
    resolution: ctx.resolution ?? undefined,
    quality: quality ?? undefined,
    aspect: aspect ?? undefined,
  }

  const rule = rules.find((candidate) => {
    return matchesCondition({ condition: candidate.when, ctx: skuContext, tier: '' })
  })

  return rule ?? null
}

function rulesTokens(params: RulePlanParams): OutputTokensResult {
  const { plan, preset, ctx } = params
  const quality = ctx.quality ?? preset.defaultQuality ?? null
  const rule = tokenRuleOf({ rules: plan.rules, preset, ctx, quality })

  if (isNil(rule)) {
    return { tokens: null, reason: `missing output token rule for ${preset.id}` }
  }

  return { tokens: rule.tokens, reason: plan.approximateReason }
}

function anchorTokens(params: AnchorPlanParams): OutputTokensResult {
  const { plan, preset, ctx } = params
  const resolution = ctx.resolution ?? preset.defaultResolution

  if (isNil(resolution)) {
    return { tokens: null, reason: `missing token anchor for ${preset.id}` }
  }

  const exact = recordValue({ record: plan.exact, key: resolution })

  if (!isNil(exact)) {
    return { tokens: exact, reason: null }
  }

  const scaled = recordValue({ record: plan.scaled, key: resolution })

  if (!isNil(scaled)) {
    return { tokens: scaled, reason: plan.approximateReason }
  }

  return { tokens: null, reason: `missing token anchor for ${preset.id} resolution=${resolution}` }
}

function measuredTokens(params: MeasuredPlanParams): OutputTokensResult {
  const { plan, preset, ctx } = params
  const quality = ctx.quality ?? preset.defaultQuality ?? null

  if (!isNil(quality)) {
    const square = recordValue({ record: plan.squareTokens, key: quality })

    if (!isNil(square)) {
      const ratio = aspectPixelRatio(preset, ctx.aspectRatio)

      if (ratio === 1) {
        return { tokens: square, reason: null }
      }

      return { tokens: square * ratio, reason: plan.scaleReason }
    }
  }

  const fallback = tokenRuleOf({
    rules: plan.fallbackRules,
    preset,
    ctx,
    quality,
  })

  if (isNil(fallback)) {
    return { tokens: null, reason: `missing output token rule for ${preset.id}` }
  }

  return { tokens: fallback.tokens, reason: plan.fallbackReason }
}

export function outputTokensOf(params: OutputTokensParams): OutputTokensResult {
  const { plan } = params

  if (plan.kind === 'rules') {
    return rulesTokens({ plan, preset: params.preset, ctx: params.ctx })
  }

  if (plan.kind === 'constant') {
    return { tokens: plan.tokens, reason: plan.approximateReason }
  }

  if (plan.kind === 'anchors') {
    return anchorTokens({ plan, preset: params.preset, ctx: params.ctx })
  }

  return measuredTokens({ plan, preset: params.preset, ctx: params.ctx })
}
