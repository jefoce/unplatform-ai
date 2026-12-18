import { isNil } from 'lodash-es'

import { isOneOf } from '../guards'
import { imageQuoteContext, quote } from '../pricing/quote'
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
}

function imageEstimate(preset: ImagePreset, options: ReuseImageOptions): number | null {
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

  const result = quote({ preset, binding: primaryBinding(preset), ctx })

  return result?.total ?? null
}

function videoEstimate(preset: VideoPreset, options: ReuseVideoOptions): number | null {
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

  const result = quote({ preset, binding: primaryBinding(preset), ctx })

  return result?.total ?? null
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
}

/**
 * Compares the old and new image estimates for the same options.
 * `deprecated` means at least one side has no price.
 */
export function imageReuseReason(params: ImageReasonParams): ReuseReasonResult {
  const { from, to, input, resolved } = params

  if (isNil(from) || from.deprecated !== true) {
    return { reason: null, priceUsd: null }
  }

  return reusePriceReason(imageEstimate(from, input), imageEstimate(to, resolved))
}

interface VideoReasonParams {
  from: VideoPreset | null
  to: VideoPreset
  input: ReuseVideoOptions
  resolved: ReuseVideoOptions
}

/**
 * Compares the old and new video estimates for the same options.
 * `deprecated` means at least one side has no price.
 */
export function videoReuseReason(params: VideoReasonParams): ReuseReasonResult {
  const { from, to, input, resolved } = params

  if (isNil(from) || from.deprecated !== true) {
    return { reason: null, priceUsd: null }
  }

  return reusePriceReason(videoEstimate(from, input), videoEstimate(to, resolved))
}
