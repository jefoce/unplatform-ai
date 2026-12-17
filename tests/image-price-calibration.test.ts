import { describe, expect, it } from 'vitest'

import { maskInputImageCount, maskSentImages } from '@/core/mask/input-images'
import { findImagePreset } from '@/core/presets/image'
import { imagePriceContext } from '@/core/pricing/image-context'
import { quote } from '@/core/pricing/quote'
import type { ImageGenerationInput } from '@/core/schemas/image-record'

/**
 * Estimate in USD for one image input, the way the submit route prices it.
 */
function estimateUsd(input: ImageGenerationInput): number {
  const preset = findImagePreset(input.presetId)

  if (preset === null) {
    throw new Error(`Unknown preset: ${input.presetId}`)
  }

  const result = quote({
    preset,
    binding: preset.bindings[0],
    ctx: imagePriceContext({ preset, input }),
  })

  if (result === null) {
    throw new Error(`No quote for ${input.presetId}`)
  }

  return result.total
}

function baseInput(presetId: string): ImageGenerationInput {
  return {
    presetId,
    prompt: '',
    count: 1,
    aspectRatio: '1:1',
    resolution: null,
    quality: null,
    background: null,
    references: [],
    seed: null,
  }
}

/**
 * Guide mask like the measured sunburst records: source plus one area ref.
 * Anonymized: only the prompt length is kept, never the text or the files.
 */
function sunburstMaskInput(transport: 'guide' | 'native-areas'): ImageGenerationInput {
  const refId = '00000000-0000-4000-8000-000000000002'

  return {
    ...baseInput('gpt-image-2.6-sunburst'),
    prompt: 'x'.repeat(262),
    aspectRatio: '16:9',
    quality: 'low',
    maskPrimaryImageId: '00000000-0000-4000-8000-000000000001',
    maskRefIds: [refId],
    maskMode: {
      transport,
      feather: 3,
      regions: [{ index: 1, maskId: 'mask-1', refIds: [refId] }],
    },
  }
}

// Audited live records from 2026-12-11: gemini 284e203f, flux 99aad76a at 1K
// and flux f0db6fc0 at 2K.
describe('image price calibration', () => {
  it('prices a 1K flux image at the audited run price', () => {
    const input: ImageGenerationInput = {
      ...baseInput('flux-3-image-klein'),
      prompt: 'x'.repeat(76),
      aspectRatio: '21:9',
      resolution: '1K',
    }

    expect(estimateUsd(input)).toBeCloseTo(0.009, 4)
  })

  it('prices a 2K flux image at the flat run price', () => {
    const input: ImageGenerationInput = {
      ...baseInput('flux-3-image-klein'),
      prompt: 'x'.repeat(76),
      aspectRatio: '21:9',
      resolution: '2K',
    }

    expect(estimateUsd(input)).toBeCloseTo(0.014, 4)
  })

  it('stays within 10% of a two-reference gemini record', () => {
    const actualUsd = 0.0684725

    const input: ImageGenerationInput = {
      ...baseInput('gemini-3.1-flash-image'),
      prompt: 'x'.repeat(1329),
      aspectRatio: '21:9',
      resolution: '1K',
      references: ['00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003'],
    }

    expect(Math.abs(estimateUsd(input) - actualUsd) / actualUsd).toBeLessThanOrEqual(0.1)
  })

  it('stays within 10% of a guide mask sunburst record', () => {
    const actualUsd = 0.045725

    expect(
      Math.abs(estimateUsd(sunburstMaskInput('guide')) - actualUsd) / actualUsd,
    ).toBeLessThanOrEqual(0.1)
  })

  it('stays within 10% of a native mask sunburst record', () => {
    const actualUsd = 0.045725

    expect(
      Math.abs(estimateUsd(sunburstMaskInput('native-areas')) - actualUsd) / actualUsd,
    ).toBeLessThanOrEqual(0.1)
  })
})

describe('mask sent image planner', () => {
  it('is the single count behind the price', () => {
    const input = sunburstMaskInput('guide')
    const preset = findImagePreset('gpt-image-2.6-sunburst')

    if (preset === null) {
      throw new Error('Missing sunburst preset')
    }

    const plan = maskSentImages({ preset, input })

    expect(plan).toHaveLength(maskInputImageCount({ preset, input }))

    expect(
      plan.map((image) => {
        return image.role
      }),
    ).toEqual(['source', 'guide', 'reference'])
  })
})
