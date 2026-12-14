import { describe, expect, it } from 'vitest'

import { findImagePreset } from '@/core/presets/image'
import { imagePriceContext } from '@/core/pricing/image-context'
import { quote } from '@/core/pricing/quote'
import type { ImageGenerationInput } from '@/core/schemas/image-record'

interface MaskInputParams {
  presetId: string
  aspectRatio: ImageGenerationInput['aspectRatio']
  resolution: string | null
  quality?: ImageGenerationInput['quality']
  refs?: number
  areas?: number
}

function maskInput(params: MaskInputParams): ImageGenerationInput {
  const { presetId, aspectRatio, resolution, quality = null, refs = 0, areas = 1 } = params

  const refsIds = Array.from({ length: refs }, (_, index) => {
    return `00000000-0000-4000-8000-00000000000${String(index + 2)}`
  })

  return {
    presetId,
    prompt: '',
    count: 1,
    aspectRatio,
    resolution,
    quality,
    background: null,
    references: [],
    seed: null,
    maskPrimaryImageId: '00000000-0000-4000-8000-000000000001',
    maskRefIds: refsIds,
    maskMode: {
      transport: 'guide',
      feather: 0,
      regions: Array.from({ length: areas }, (_, index) => {
        return { index: index + 1, maskId: `mask-${String(index + 1)}`, refIds: refsIds }
      }),
    },
  }
}

/**
 * Estimate in USD from the preset fallback SKUs, the way the submit route prices it.
 */
function estimateUsd(input: ImageGenerationInput, outputPixels?: number): number {
  const preset = findImagePreset(input.presetId)

  if (preset === null) {
    throw new Error(`Unknown preset: ${input.presetId}`)
  }

  const result = quote({
    preset,
    binding: preset.bindings[0],
    ctx: imagePriceContext({ preset, input, outputPixels }),
  })

  if (result === null) {
    throw new Error(`No quote for ${input.presetId}`)
  }

  return result.total
}

function within(actual: number, measured: number): boolean {
  return Math.abs(actual - measured) / measured <= 0.25
}

// Audited mask records from 2026-12-14 in ~/.unplatform-ai/images, read only.
describe('mask estimate matches the measured run price', () => {
  it('prices a minimax 1K guide mask on the real padded frame', () => {
    const actual = 0.0386177
    const input = maskInput({ presetId: 'minimax-h3-image', aspectRatio: '1:1', resolution: '1K' })
    const estimate = estimateUsd(input, 1568 * 1568)

    expect(within(estimate, actual)).toBe(true)
  })

  it('prices a gemini nano banana 3 guide mask with its area ref', () => {
    const actual = 0.0506895

    const input = maskInput({
      presetId: 'gemini-nano-banana-3',
      aspectRatio: '16:9',
      resolution: '1K',
      refs: 1,
    })

    const estimate = estimateUsd(input)

    expect(within(estimate, actual)).toBe(true)
  })

  it('prices a gpt image 2.6 flare guide mask', () => {
    const actual = 0.045695

    const input = maskInput({
      presetId: 'gpt-image-2.6-flare',
      aspectRatio: '16:9',
      quality: 'low',
      resolution: null,
      refs: 1,
    })

    const estimate = estimateUsd(input)

    expect(within(estimate, actual)).toBe(true)
  })

  it('shows flux 3.1 image 1K mask as unknown, not the low SKU line', () => {
    const preset = findImagePreset('flux-3-1-image')

    const input = maskInput({
      presetId: 'flux-3-1-image',
      aspectRatio: '16:9',
      resolution: '1K',
      refs: 1,
    })

    if (preset === null) {
      throw new Error('Missing flux preset')
    }

    // The SKU has only flat output lines (0.010 at 1K) and no input line. Five
    // records billed 0.015, so the estimate must not ship 0.010 as the price.
    const result = quote({
      preset,
      binding: preset.bindings[0],
      ctx: imagePriceContext({ preset, input }),
    })

    expect(result).toBeNull()
  })

  it('prices a flux 3 image klein 1K mask at the flat run price', () => {
    const actual = 0.009

    const input = maskInput({
      presetId: 'flux-3-image-klein',
      aspectRatio: '16:9',
      resolution: '1K',
      refs: 1,
    })

    expect(within(estimateUsd(input), actual)).toBe(true)
  })
})
