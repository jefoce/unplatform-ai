import { describe, expect, it } from 'vitest'

import { primaryBinding } from '@/core/presets/common/bindings'
import { findImagePreset } from '@/core/presets/image'
import { imagePriceContext } from '@/core/pricing/image-context'
import { quoteImageWithFallback } from '@/core/pricing/quote-fallback'
import type { ImageGenerationInput } from '@/core/schemas/image-record'

interface FitInputParams {
  resolution: string
  aspectRatio?: string
  references?: readonly string[]
}

function fitInput(params: FitInputParams): ImageGenerationInput {
  return {
    presetId: 'minimax-h3-image',
    prompt: 'a cat',
    count: 1,
    aspectRatio: params.aspectRatio ?? '1:1',
    resolution: params.resolution,
    quality: null,
    background: null,
    references: [...(params.references ?? [])],
    seed: null,
  }
}

function totalUsd(input: ImageGenerationInput): number {
  const preset = findImagePreset('minimax-h3-image')

  if (preset === null) {
    throw new Error('Missing minimax-h3-image preset')
  }

  const result = quoteImageWithFallback({
    preset,
    binding: primaryBinding(preset),
    ctx: imagePriceContext({ preset, input }),
  })

  if (result.quote === null) {
    throw new Error('Expected a MiniMax H3 Image quote')
  }

  return result.quote.total
}

describe('MiniMax H3 Image reference token fit', () => {
  it('matches the reference charges with 4987 tokens per reference', () => {
    const oneRef = totalUsd(fitInput({ resolution: '1K', references: ['ref-1'] }))

    const twoRefs = totalUsd(
      fitInput({ resolution: '2K', aspectRatio: '9:16', references: ['ref-1', 'ref-2'] }),
    )

    expect(oneRef).toBeCloseTo(0.032045, 5)
    expect(twoRefs).toBeCloseTo(0.039526, 5)
    expect(Math.abs(twoRefs - 0.03825) / 0.03825).toBeLessThanOrEqual(0.05)
  })
})
