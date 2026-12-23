import { isNil } from 'lodash-es'

import { isOneOf } from '../guards'
import { liveQuoteInput } from '../pricing/live-pricing'
import { imageQuoteContext, quote } from '../pricing/quote'
import type { PricingInfo } from '../pricing/types'
import { videoQuoteContext } from '../pricing/video-context'
import { primaryBinding } from './common/bindings'
import type { ImageBackground, ImageComplexity, ImagePreset, ImageQuality } from './image/types'
import type { VideoPreset, VideoQuality } from './video/types'

const REUSE_REASONS = ['same-price', 'price-changed', 'deprecated'] as const

export type ReuseReason = (typeof REUSE_REASONS)[number]

export function isReuseReason(value: unknown): value is ReuseReason {
  return isOneOf(REUSE_REASONS, value)
}

export interface ReuseImageOptions {
  aspectRatio: string
  resolution: string | null
  quality: ImageQuality | null
  background: ImageBackground | null
  complexity: ImageComplexity | null
}

export interface ReuseVideoOptions {
  aspectRatio: string
  resolution: string
  duration: number
  audio: boolean
  quality?: VideoQuality | null
}

export interface ReuseReasonResult {
  reason: ReuseReason | null
  priceUsd: number | null
  isApproximate?: boolean
}

interface PriceEstimate {
  usd: number | null
  isApproximate: boolean
}

interface ImageEstimateParams {
  preset: ImagePreset
  options: ReuseImageOptions
  pricing?: PricingInfo | null
}

function imageEstimate(params: ImageEstimateParams): PriceEstimate {
  const { preset, options, pricing } = params
  const isAspectListed = isOneOf(preset.aspectRatios, options.aspectRatio)
  const aspectRatio = isAspectListed ? options.aspectRatio : preset.defaultAspectRatio

  const ctx = imageQuoteContext(preset, {
    count: 1,
    aspectRatio,
    resolution: options.resolution,
    quality: options.quality,
    background: options.background,
    references: [],
    promptChars: 0,
  })

  const live = liveQuoteInput(pricing)

  const result = quote({
    preset,
    binding: primaryBinding(preset),
    ctx,
    skus: live.skus,
    lines: live.lines,
  })

  return { usd: result?.total ?? null, isApproximate: result?.isApproximate ?? !live.isLive }
}

interface VideoEstimateParams {
  preset: VideoPreset
  options: ReuseVideoOptions
  pricing?: PricingInfo | null
}

function videoEstimate(params: VideoEstimateParams): PriceEstimate {
  const { preset, options, pricing } = params
  const isAspectListed = isOneOf(preset.aspectRatios, options.aspectRatio)
  const aspect = isAspectListed ? options.aspectRatio : preset.defaultAspectRatio

  const ctx = videoQuoteContext({
    preset,
    input: {
      resolution: options.resolution,
      aspect,
      quality: options.quality ?? null,
      audio: options.audio,
      duration: options.duration,
      promptChars: 0,
      references: { image: 0, video: 0, audio: 0 },
      frameImages: 0,
      referenceSeconds: 0,
    },
  })

  const live = liveQuoteInput(pricing)

  const result = quote({
    preset,
    binding: primaryBinding(preset),
    ctx,
    skus: live.skus,
    lines: live.lines,
  })

  return { usd: result?.total ?? null, isApproximate: result?.isApproximate ?? !live.isLive }
}

export function reusePriceReason(
  previousPrice: number | null,
  nextPrice: number | null,
): ReuseReasonResult {
  const hasPrices = !isNil(previousPrice) && !isNil(nextPrice) && previousPrice > 0 && nextPrice > 0

  if (!hasPrices) {
    return { reason: 'deprecated', priceUsd: nextPrice }
  }

  const delta = Math.abs(nextPrice - previousPrice) / previousPrice
  const isSamePrice = delta <= 0.01
  const reason = isSamePrice ? 'same-price' : 'price-changed'

  return { reason, priceUsd: nextPrice }
}

interface ImageReasonParams {
  from: ImagePreset | null
  to: ImagePreset
  input: ReuseImageOptions
  resolved: ReuseImageOptions
  pricing?: PricingInfo | null
}

/**
 * Compares the old and new image estimates for the same options.
 * `deprecated` means at least one side has no price.
 */
export function imageReuseReason(params: ImageReasonParams): ReuseReasonResult {
  const { from, to, input, resolved, pricing } = params

  if (isNil(from) || from.deprecated !== true) {
    return { reason: null, priceUsd: null }
  }

  const previous = imageEstimate({ preset: from, options: input })
  const next = imageEstimate({ preset: to, options: resolved, pricing })

  return { ...reusePriceReason(previous.usd, next.usd), isApproximate: next.isApproximate }
}

interface VideoReasonParams {
  from: VideoPreset | null
  to: VideoPreset
  input: ReuseVideoOptions
  resolved: ReuseVideoOptions
  pricing?: PricingInfo | null
}

/**
 * Compares the old and new video estimates for the same options.
 * `deprecated` means at least one side has no price.
 */
export function videoReuseReason(params: VideoReasonParams): ReuseReasonResult {
  const { from, to, input, resolved, pricing } = params

  if (isNil(from) || from.deprecated !== true) {
    return { reason: null, priceUsd: null }
  }

  const previous = videoEstimate({ preset: from, options: input })
  const next = videoEstimate({ preset: to, options: resolved, pricing })

  return { ...reusePriceReason(previous.usd, next.usd), isApproximate: next.isApproximate }
}
