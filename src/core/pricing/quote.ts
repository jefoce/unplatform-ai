import { isNil } from 'lodash-es'

import { planImageCalls } from '../plan-image-calls'
import type { BindingBase, ProviderBinding } from '../presets/common/binding'
import { primaryBinding } from '../presets/common/bindings'
import type { ImageAspectChoice, ImagePreset, ImageQuality } from '../presets/image/types'
import type { VideoPreset } from '../presets/video/types'
import { imageTokenCost, perImageCost, perRunCost, perSecondCost, videoTokenCost } from './formulas'
import { quoteImageLinesInternal } from './image-calculator'
import type { PriceLine } from './line-types'
import { imageLineSource, videoLineSource } from './quote-lines'
import {
  hasBilling,
  isVideoBillingModel,
  type LegacyPricingConfig,
  type PriceQuote,
  type PriceUnit,
  type PricingConfig,
  type Quote,
  type QuoteSource,
  type SkuTable,
} from './types'
import { quoteVideoLinesInternal } from './video-calculator'
import type { VideoQuoteContext } from './video-context'

/** The image estimate only needs the settings that change the billed amount. */
export interface ImagePriceInput {
  count: number
  aspectRatio: ImageAspectChoice
  resolution: string | null
  quality: ImageQuality | null
  background: string | null
  references: readonly string[]

  /**
   * Images the built request carries, masks included.
   * Defaults to the references.
   */
  inputImages?: number

  /**
   * True when the request carries a mask, so a preset can refuse to price it.
   */
  hasMask?: boolean

  /**
   * Prompt length, not text.
   * Tokens are estimated at four characters each.
   */
  promptChars: number
}

export interface ImageQuoteContext extends Omit<ImagePriceInput, 'references'> {
  kind: 'image'
  references: number
  calls: number
}

export interface VideoQuoteParams {
  preset: VideoPreset
  binding: ProviderBinding
  ctx: VideoQuoteContext
  skus?: SkuTable
  lines?: readonly PriceLine[]
}

export interface ImageQuoteParams {
  preset: ImagePreset
  binding: BindingBase
  ctx: ImageQuoteContext
  skus?: SkuTable
  lines?: readonly PriceLine[]
}

function sourceOf(skus: SkuTable | undefined): QuoteSource {
  if (isNil(skus)) {
    return 'fallback'
  }

  return 'live'
}

function isVideoQuote(params: VideoQuoteParams | ImageQuoteParams): params is VideoQuoteParams {
  return params.ctx.kind === 'video'
}

/**
 * One quote for either kind. The binding decides the provider and the formula.
 */
export function quote(params: VideoQuoteParams | ImageQuoteParams): Quote | null {
  const table = params.skus ?? params.binding.pricing.fallback
  const source = sourceOf(params.skus)

  const pricing = params.binding.pricing

  if (isVideoQuote(params)) {
    if (hasBilling(pricing)) {
      if (isVideoBillingModel(pricing.billing)) {
        const input = videoLineSource(params)

        return quoteVideoLinesInternal({
          preset: params.preset,
          binding: params.binding,
          ctx: params.ctx,
          lines: input.lines,
          source: input.source,
        }).quote
      }

      return null
    }

    const result = videoCost({
      preset: params.preset,
      pricing,
      ctx: params.ctx,
      table,
    })

    if (isNil(result)) {
      return null
    }

    return { ...result, source }
  }

  if (hasBilling(pricing)) {
    const input = imageLineSource(params)

    return quoteImageLinesInternal({
      preset: params.preset,
      binding: params.binding,
      ctx: params.ctx,
      lines: input.lines,
      source: input.source,
    }).quote
  }

  const result = imageCost({
    preset: params.preset,
    pricing,
    ctx: params.ctx,
    table,
  })

  if (isNil(result)) {
    return null
  }

  return { ...result, source }
}

function isPriced(result: Quote | null): result is Quote {
  return !isNil(result) && result.total > 0
}

/**
 * Live quote, or the preset fallback when the table cannot price the input.
 * Live lines never fall back: a missing line stays unknown.
 */
export function quoteWithFallback(params: VideoQuoteParams | ImageQuoteParams): Quote | null {
  const live = quote(params)

  if (isPriced(live)) {
    return live
  }

  if (isVideoQuote(params)) {
    if (hasBilling(params.binding.pricing) && !isNil(params.lines)) {
      return null
    }

    return quote({ ...params, skus: undefined, lines: undefined })
  }

  if (hasBilling(params.binding.pricing) && !isNil(params.lines)) {
    return null
  }

  return quote({ ...params, skus: undefined, lines: undefined })
}

interface VideoCostParams {
  preset: VideoPreset
  pricing: LegacyPricingConfig
  ctx: VideoQuoteContext
  table: SkuTable
}

function videoCost(params: VideoCostParams) {
  const { pricing } = params

  if (pricing.formula === 'perSecond') {
    return perSecondCost(params)
  }

  if (pricing.formula === 'videoTokens') {
    return videoTokenCost(params)
  }

  if (pricing.formula === 'perRun') {
    return perRunCost({
      table: params.table,
      units: Math.max(pricing.minBillableSec ?? 0, params.ctx.duration),
    })
  }

  return null
}

interface ImageCostParams {
  preset: ImagePreset
  pricing: LegacyPricingConfig
  ctx: ImageQuoteContext
  table: SkuTable
}

function imageCost(params: ImageCostParams) {
  const { pricing, ctx } = params

  if (pricing.isMaskPriceUnknown === true && ctx.hasMask === true) {
    return null
  }

  if (pricing.formula === 'perImage') {
    return perImageCost(params)
  }

  if (pricing.formula === 'imageTokens') {
    return imageTokenCost(params)
  }

  if (pricing.formula === 'perRun') {
    return perRunCost({
      table: params.table,
      units: params.ctx.count,
      runs: params.ctx.calls,
    })
  }

  return null
}

/** Context for one image input, with the provider call count. */
export function imageQuoteContext(preset: ImagePreset, input: ImagePriceInput): ImageQuoteContext {
  return {
    kind: 'image',
    count: input.count,
    calls: planImageCalls(input.count, preset).length,
    aspectRatio: input.aspectRatio,
    resolution: input.resolution,
    quality: input.quality,
    background: input.background,
    references: input.inputImages ?? input.references.length,
    hasMask: input.hasMask,
    promptChars: input.promptChars,
  }
}

/**
 * Seconds the provider bills, honoring the preset floor.
 */
export function billableSeconds(preset: VideoPreset, duration: number): number {
  return Math.max(primaryBinding(preset).pricing.minBillableSec ?? 0, duration)
}

export function imageUnitOf(pricing: PricingConfig): PriceUnit {
  if (hasBilling(pricing)) {
    if (!isVideoBillingModel(pricing.billing) && pricing.billing.kind === 'imageTokens') {
      return 'token'
    }

    return 'image'
  }

  if (pricing.formula === 'imageTokens') {
    return 'token'
  }

  return 'image'
}

/**
 * Quote for a mask run whose extra images the SKU cannot price.
 * The run stays allowed, so the amounts are null instead of a low guess.
 */
export function unknownMaskQuote(pricing: PricingConfig): PriceQuote {
  return {
    usd: null,
    listUsd: null,
    discount: 0,
    perImageUsd: null,
    unit: imageUnitOf(pricing),
    isApproximate: true,
    isLearned: false,
  }
}

interface LearnedImageQuoteParams {
  pricing: PricingConfig
  actualUsd: number
  count: number
}

/**
 * Last actual run price reused as the estimate for the same request signature.
 */
export function learnedImageQuote(params: LearnedImageQuoteParams): PriceQuote {
  const { pricing, actualUsd, count } = params

  return {
    usd: actualUsd,
    listUsd: actualUsd,
    discount: 0,
    perImageUsd: actualUsd / Math.max(count, 1),
    unit: imageUnitOf(pricing),
    isApproximate: false,
    isLearned: true,
  }
}
