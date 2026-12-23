import { isEmpty, isNil } from 'lodash-es'

import type { ImagePreset } from '../presets/image/types'
import { type ImageLineContext, imageMissingLine, selectImageLine } from './image-match'
import type { PriceLine } from './line-types'
import type { ImageBillingModel, ImageReferenceTokenBilling, ImageTextBilling } from './types'

export interface InputLineParams {
  preset: ImagePreset
  billing: ImageBillingModel
  ctx: ImageLineContext
  lines: readonly PriceLine[]
  billable: 'input_image' | 'input_text'
  unit: 'image' | 'token'
  isOptional: boolean
}

export interface InputLineResult {
  line: PriceLine | null
  reason: string | null
}

export interface TokenInputCostParams {
  input: ImageTextBilling | ImageReferenceTokenBilling
  preset: ImagePreset
  billing: ImageBillingModel
  ctx: ImageLineContext
  lines: readonly PriceLine[]
  reasons: string[]
}

export interface CostResult {
  cost: number | null
  reason: string | null
}

export function addReason(reasons: string[], reason: string | null): void {
  if (isNil(reason) || isEmpty(reason) || reasons.includes(reason)) {
    return
  }

  reasons.push(reason)
}

export function inputLineOf(params: InputLineParams): InputLineResult {
  const { preset, billing, ctx, lines, billable, unit, isOptional } = params
  const line = selectImageLine({ preset, ctx, billing, lines, billable, unit })

  if (!isNil(line)) {
    return { line, reason: null }
  }

  if (isOptional) {
    return { line: null, reason: null }
  }

  return { line: null, reason: imageMissingLine({ preset, ctx, billable, unit }) }
}

function tokenQuantityOf(params: TokenInputCostParams): number {
  const { input, ctx } = params

  if (input.billable === 'input_text') {
    return ctx.calls
  }

  return ctx.references * ctx.calls
}

function tokenCountOf(params: TokenInputCostParams): number {
  const { input, ctx } = params

  if (input.billable === 'input_image') {
    return input.tokens
  }

  if (!isNil(input.fixedTokens)) {
    return input.fixedTokens
  }

  return Math.ceil(ctx.promptChars / 4)
}

export function tokenInputCost(params: TokenInputCostParams): CostResult {
  const { input, preset, billing, ctx, lines, reasons } = params

  const selected = inputLineOf({
    preset,
    billing,
    ctx,
    lines,
    billable: input.billable,
    unit: input.unit,
    isOptional: input.isOptional,
  })

  if (isNil(selected.line)) {
    if (!isNil(selected.reason)) {
      return { cost: null, reason: selected.reason }
    }

    return { cost: 0, reason: null }
  }

  addReason(reasons, input.approximateReason)

  const cost = tokenCountOf(params) * selected.line.rateUsd * tokenQuantityOf(params)

  return { cost, reason: null }
}
