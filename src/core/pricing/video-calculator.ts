import { isNil } from 'lodash-es'

import type { ProviderBinding } from '../presets/common/binding'
import type { VideoPreset } from '../presets/video/types'
import type { PriceBillable, PriceLine, PriceLineUnit } from './line-types'
import { warnMissingPriceLine } from './lines-warn'
import {
  isVideoBillingModel,
  type PerSecondBillingModel,
  type PricingConfig,
  type Quote,
  type QuoteSource,
  type VideoBillingModel,
} from './types'
import type { VideoQuoteContext } from './video-context'
import { hasReferenceImage, runMinimumOf, selectContextLine } from './video-match'

export interface LineQuoteResult {
  quote: Quote | null
  reason: string | null
}

export interface VideoLinesQuoteInternalParams {
  preset: VideoPreset
  binding: ProviderBinding
  ctx: VideoQuoteContext
  lines: readonly PriceLine[]
  source: QuoteSource
}

export interface VideoRateResult {
  rate: number | null
  reason: string | null
}

export interface VideoRateFromLinesParams {
  preset: VideoPreset
  binding: ProviderBinding
  ctx: VideoQuoteContext
  lines: readonly PriceLine[]
}

interface VideoRateParams {
  preset: VideoPreset
  billing: VideoBillingModel
  pricing: PricingConfig
  ctx: VideoQuoteContext
  lines: readonly PriceLine[]
}

interface TokenRateParams {
  preset: VideoPreset
  pricing: PricingConfig
  ctx: VideoQuoteContext
  line: PriceLine
}

interface SelectedChargeParams {
  preset: VideoPreset
  billing: VideoBillingModel
  ctx: VideoQuoteContext
  lines: readonly PriceLine[]
  billable: PriceBillable
  unit: PriceLineUnit
  quantity: number
}

interface ChargeValue {
  value: number | null
  reason: string | null
}

interface PerSecondTotalParams {
  preset: VideoPreset
  billing: PerSecondBillingModel
  pricing: PricingConfig
  ctx: VideoQuoteContext
  lines: readonly PriceLine[]
  outputRate: number
}

interface VideoTokenTotalParams {
  pricing: PricingConfig
  ctx: VideoQuoteContext
  outputRate: number
}

interface QuoteValuesParams {
  total: number
  outputRate: number
  isApproximate: boolean
}

interface QuoteWithSourceParams {
  result: LineQuoteResult
  source: QuoteSource
  billing: VideoBillingModel
}

function outputBillableOf(billing: VideoBillingModel, ctx: VideoQuoteContext): PriceBillable {
  if (
    !isNil(billing.referenceOutput) &&
    billing.referenceOutput.when === 'image_reference' &&
    hasReferenceImage(ctx)
  ) {
    return billing.referenceOutput.billable
  }

  return billing.outputBillable
}

function tokenRateOf(params: TokenRateParams): VideoRateResult {
  const { preset, pricing, ctx, line } = params
  const fps = pricing.fps

  if (isNil(ctx.outputSize) || isNil(fps)) {
    const reason = `${preset.id} videoTokens missing output size or fps resolution=${ctx.resolution.toLowerCase()}`

    warnMissingPriceLine(reason)

    return { rate: null, reason }
  }

  const tokensPerSecond = (ctx.outputSize.width * ctx.outputSize.height * fps) / 1024

  return { rate: tokensPerSecond * line.rateUsd, reason: null }
}

function videoRate(params: VideoRateParams): VideoRateResult {
  const { preset, billing, pricing, ctx, lines } = params
  const billable = outputBillableOf(billing, ctx)

  const selected = selectContextLine({
    preset,
    ctx,
    billing,
    lines,
    billable,
    unit: billing.outputUnit,
  })

  if (isNil(selected.line)) {
    return { rate: null, reason: selected.reason }
  }

  if (billing.kind === 'perSecond') {
    return { rate: selected.line.rateUsd, reason: null }
  }

  return tokenRateOf({ preset, pricing, ctx, line: selected.line })
}

function selectedCharge(params: SelectedChargeParams): ChargeValue {
  const { preset, billing, ctx, lines, billable, unit, quantity } = params
  const selected = selectContextLine({ preset, ctx, billing, lines, billable, unit })

  if (isNil(selected.line)) {
    return { value: null, reason: selected.reason }
  }

  return { value: selected.line.rateUsd * quantity, reason: null }
}

function perSecondQuote(params: QuoteValuesParams): LineQuoteResult {
  const { total, outputRate } = params

  return {
    quote: {
      perUnit: outputRate,
      total,
      isApproximate: false,
      unit: 'second',
      source: 'live',
    },
    reason: null,
  }
}

function perSecondTotal(params: PerSecondTotalParams): LineQuoteResult {
  const { preset, billing, pricing, ctx, lines, outputRate } = params
  const minSeconds = pricing.minBillableSec ?? 0
  const referenceFactor = pricing.referenceVideoFactor ?? 0
  const billedSeconds = Math.max(minSeconds, ctx.duration)
  let total = outputRate * billedSeconds

  if (!isNil(billing.inputVideo)) {
    if (ctx.referenceSeconds > 0) {
      const charge = selectContextLine({
        preset,
        ctx,
        billing,
        lines,
        billable: billing.inputVideo.billable,
        unit: billing.inputVideo.unit,
      })

      if (isNil(charge.line)) {
        return { quote: null, reason: charge.reason }
      }

      total += charge.line.rateUsd * ctx.referenceSeconds * referenceFactor
    }
  } else if (ctx.referenceSeconds > 0) {
    total += outputRate * ctx.referenceSeconds * referenceFactor
  }

  if (!isNil(billing.referenceImages) && ctx.referenceImages > 0) {
    const charge = selectedCharge({
      preset,
      billing,
      ctx,
      lines,
      billable: billing.referenceImages.billable,
      unit: billing.referenceImages.unit,
      quantity: ctx.referenceImages,
    })

    if (isNil(charge.value)) {
      return { quote: null, reason: charge.reason }
    }

    total += charge.value
  }

  total = Math.max(total, runMinimumOf(lines))

  return perSecondQuote({ total, outputRate, isApproximate: false })
}

function videoTokenQuote(params: QuoteValuesParams): LineQuoteResult {
  const { total, outputRate } = params

  return {
    quote: {
      perUnit: outputRate,
      total,
      isApproximate: true,
      unit: 'second',
      source: 'live',
    },
    reason: null,
  }
}

function videoTokenTotal(params: VideoTokenTotalParams): LineQuoteResult {
  const { pricing, ctx, outputRate } = params
  const minSeconds = pricing.minBillableSec ?? 0
  const referenceFactor = pricing.referenceVideoFactor ?? 0
  const billedSeconds = Math.max(minSeconds, ctx.duration) + ctx.referenceSeconds * referenceFactor
  const total = outputRate * billedSeconds

  return videoTokenQuote({ total, outputRate, isApproximate: true })
}

function quoteWithSource(params: QuoteWithSourceParams): LineQuoteResult {
  const { result, source, billing } = params

  if (isNil(result.quote)) {
    return result
  }

  const quote: Quote = {
    ...result.quote,
    isApproximate: source === 'fallback' || billing.kind === 'videoTokens',
    source,
  }

  return { quote, reason: null }
}

export function quoteVideoLinesInternal(params: VideoLinesQuoteInternalParams): LineQuoteResult {
  const { preset, binding, ctx, lines, source } = params
  const pricing = binding.pricing
  const billing = pricing.billing

  if (isNil(billing) || !isVideoBillingModel(billing)) {
    return { quote: null, reason: `no billing model for ${preset.id}` }
  }

  const rate = videoRate({ preset, billing, pricing, ctx, lines })

  if (isNil(rate.rate)) {
    return { quote: null, reason: rate.reason }
  }

  let result: LineQuoteResult

  if (billing.kind === 'perSecond') {
    result = perSecondTotal({ preset, billing, pricing, ctx, lines, outputRate: rate.rate })
  } else {
    result = videoTokenTotal({ pricing, ctx, outputRate: rate.rate })
  }

  return quoteWithSource({ result, source, billing })
}

export function videoRateFromLinesInternal(params: VideoRateFromLinesParams): VideoRateResult {
  const { preset, binding, ctx, lines } = params
  const billing = binding.pricing.billing

  if (isNil(billing) || !isVideoBillingModel(billing)) {
    return { rate: null, reason: `no billing model for ${preset.id}` }
  }

  return videoRate({ preset, billing, pricing: binding.pricing, ctx, lines })
}
