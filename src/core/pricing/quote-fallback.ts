import { isNil } from 'lodash-es'

import { quoteImageLinesInternal } from './image-calculator'
import { parseImagePricingSkus, parseVideoPricingSkus } from './lines'
import { type ImageQuoteParams, quoteWithFallback, type VideoQuoteParams } from './quote'
import { imageLineSource, videoLineSource } from './quote-lines'
import { isVideoBillingModel } from './types'
import { type LineQuoteResult, quoteVideoLinesInternal } from './video-calculator'

export function quoteVideoWithFallback(params: VideoQuoteParams): LineQuoteResult {
  const billing = params.binding.pricing.billing

  if (isNil(billing) || !isVideoBillingModel(billing)) {
    return { quote: quoteWithFallback(params), reason: null }
  }

  const input = videoLineSource(params)

  const result = quoteVideoLinesInternal({
    preset: params.preset,
    binding: params.binding,
    ctx: params.ctx,
    lines: input.lines,
    source: input.source,
  })

  if (!isNil(result.quote) || !isNil(params.lines) || input.source === 'fallback') {
    return result
  }

  const fallbackLines = parseVideoPricingSkus(params.binding.pricing.fallback).lines

  return quoteVideoLinesInternal({
    preset: params.preset,
    binding: params.binding,
    ctx: params.ctx,
    lines: fallbackLines,
    source: 'fallback',
  })
}

export function quoteImageWithFallback(params: ImageQuoteParams): LineQuoteResult {
  const billing = params.binding.pricing.billing

  if (isNil(billing) || isVideoBillingModel(billing)) {
    return { quote: quoteWithFallback(params), reason: null }
  }

  const input = imageLineSource(params)

  const result = quoteImageLinesInternal({
    preset: params.preset,
    binding: params.binding,
    ctx: params.ctx,
    lines: input.lines,
    source: input.source,
  })

  if (!isNil(result.quote) || !isNil(params.lines) || input.source === 'fallback') {
    return result
  }

  const fallbackLines = parseImagePricingSkus(params.binding.pricing.fallback).lines

  return quoteImageLinesInternal({
    preset: params.preset,
    binding: params.binding,
    ctx: params.ctx,
    lines: fallbackLines,
    source: 'fallback',
  })
}
