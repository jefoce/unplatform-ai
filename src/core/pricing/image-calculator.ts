import { isEmpty, isNil } from 'lodash-es'

import type { BindingBase } from '../presets/common/binding'
import type { ImagePreset } from '../presets/image/types'
import { addReason, inputLineOf, tokenInputCost } from './image-input'
import { type ImageLineContext, imageMissingLine, selectImageLine } from './image-match'
import { outputTokensOf } from './image-token'
import type { PriceLine } from './line-types'
import { warnMissingPriceLine } from './lines-warn'
import {
  type ImageBillingModel,
  type ImagePerImageBillingModel,
  type ImageTokenBillingModel,
  isVideoBillingModel,
  type Quote,
  type QuoteSource,
} from './types'
import type { LineQuoteResult } from './video-calculator'

export interface ImageLinesQuoteParams {
  preset: ImagePreset
  binding: BindingBase
  ctx: ImageLineContext
  lines: readonly PriceLine[]
  source: QuoteSource
}

interface TotalResult {
  total: number | null
  reasons: string[]
  reason: string | null
}

interface PerImageTotalParams {
  preset: ImagePreset
  billing: ImagePerImageBillingModel
  ctx: ImageLineContext
  lines: readonly PriceLine[]
}

interface TokenTotalParams {
  preset: ImagePreset
  billing: ImageTokenBillingModel
  ctx: ImageLineContext
  lines: readonly PriceLine[]
}

interface BuildQuoteParams {
  billing: ImageBillingModel
  ctx: ImageLineContext
  total: number
  reasons: readonly string[]
  source: QuoteSource
}

interface TokenMissingParams {
  preset: ImagePreset
  ctx: ImageLineContext
  reason: string
}

function perImageTotal(params: PerImageTotalParams): TotalResult {
  const { preset, billing, ctx, lines } = params

  const output = selectImageLine({
    preset,
    ctx,
    billing,
    lines,
    billable: billing.outputBillable,
    unit: billing.outputUnit,
  })

  if (isNil(output)) {
    return {
      total: null,
      reasons: [],
      reason: imageMissingLine({
        preset,
        ctx,
        billable: billing.outputBillable,
        unit: billing.outputUnit,
      }),
    }
  }

  let total = output.rateUsd * ctx.count

  if (!isNil(billing.referenceImages) && ctx.references > 0) {
    const input = inputLineOf({
      preset,
      billing,
      ctx,
      lines,
      billable: billing.referenceImages.billable,
      unit: billing.referenceImages.unit,
      isOptional: billing.referenceImages.isOptional,
    })

    if (!isNil(input.reason)) {
      return { total: null, reasons: [], reason: input.reason }
    }

    if (!isNil(input.line)) {
      total += input.line.rateUsd * ctx.references * ctx.calls
    }
  }

  return { total, reasons: [], reason: null }
}

function tokenMissingReason(params: TokenMissingParams): string {
  const { preset, ctx, reason } = params
  const detail = `${preset.id} resolution=${ctx.resolution ?? 'default'} quality=${ctx.quality ?? 'auto'}: ${reason}`

  warnMissingPriceLine(detail)

  return detail
}

function imageTokenTotal(params: TokenTotalParams): TotalResult {
  const { preset, billing, ctx, lines } = params

  const output = selectImageLine({
    preset,
    ctx,
    billing,
    lines,
    billable: billing.outputBillable,
    unit: billing.outputUnit,
  })

  if (isNil(output)) {
    return {
      total: null,
      reasons: [],
      reason: imageMissingLine({
        preset,
        ctx,
        billable: billing.outputBillable,
        unit: billing.outputUnit,
      }),
    }
  }

  const tokens = outputTokensOf({ plan: billing.outputTokens, preset, ctx })

  if (isNil(tokens.tokens)) {
    const reason = tokens.reason ?? `missing output tokens for ${preset.id}`

    return {
      total: null,
      reasons: [],
      reason: tokenMissingReason({ preset, ctx, reason }),
    }
  }

  const reasons: string[] = []
  let total = tokens.tokens * output.rateUsd * ctx.count

  addReason(reasons, tokens.reason)

  if (!isNil(billing.inputText)) {
    const text = tokenInputCost({
      input: billing.inputText,
      preset,
      billing,
      ctx,
      lines,
      reasons,
    })

    if (isNil(text.cost)) {
      return { total: null, reasons, reason: text.reason }
    }

    total += text.cost
  }

  if (!isNil(billing.inputImage) && ctx.references > 0) {
    const image = tokenInputCost({
      input: billing.inputImage,
      preset,
      billing,
      ctx,
      lines,
      reasons,
    })

    if (isNil(image.cost)) {
      return { total: null, reasons, reason: image.reason }
    }

    total += image.cost
  }

  return { total, reasons, reason: null }
}

function buildQuote(params: BuildQuoteParams): LineQuoteResult {
  const { billing, ctx, total, reasons, source } = params
  const combined = [...reasons]

  if (source === 'fallback') {
    addReason(combined, 'Preset fallback rates are approximate')
  }

  let reason: string | null = null

  if (!isEmpty(combined)) {
    reason = combined.join('. ')
  }

  const quote: Quote = {
    perUnit: total / Math.max(ctx.count, 1),
    total,
    isApproximate: source === 'fallback' || !isEmpty(combined),
    unit: billing.outputUnit,
    source,
    reason,
  }

  return { quote, reason }
}

export function quoteImageLinesInternal(params: ImageLinesQuoteParams): LineQuoteResult {
  const { preset, binding, ctx, lines, source } = params
  const pricing = binding.pricing
  const billing = pricing.billing

  if (isNil(billing) || isVideoBillingModel(billing)) {
    return { quote: null, reason: `no image billing model for ${preset.id}` }
  }

  if (pricing.isMaskPriceUnknown === true && ctx.hasMask === true) {
    return { quote: null, reason: `${preset.id} mask run uses learned mask pricing` }
  }

  let result: TotalResult

  if (billing.kind === 'imagePerImage') {
    result = perImageTotal({ preset, billing, ctx, lines })
  } else {
    result = imageTokenTotal({ preset, billing, ctx, lines })
  }

  if (isNil(result.total)) {
    return { quote: null, reason: result.reason }
  }

  return buildQuote({ billing, ctx, total: result.total, reasons: result.reasons, source })
}

export function quoteImageLines(params: ImageLinesQuoteParams): LineQuoteResult {
  return quoteImageLinesInternal(params)
}
