import { describe, expect, it } from 'vitest'

import { imageEstimateBody } from '@/core/api/image'
import { maskInputImageCount } from '@/core/mask/input-images'
import type { MaskTransport } from '@/core/mask/transport'
import { GPT_IMAGE_26_SUNBURST } from '@/core/presets/image/openai/gpt-image-2.6-sunburst'
import { imageQuoteContext } from '@/core/pricing/quote'
import type { ImageGenerationInput } from '@/core/schemas/image-record'

interface MaskInputParams {
  transport: MaskTransport
  extraRefs: number
  areas: number
}

function maskInput(params: MaskInputParams): ImageGenerationInput {
  const { transport, extraRefs, areas } = params

  return {
    presetId: GPT_IMAGE_26_SUNBURST.id,
    prompt: '',
    count: 1,
    aspectRatio: '1:1',
    resolution: null,
    quality: null,
    background: null,
    references: [],
    seed: null,
    maskPrimaryImageId: '00000000-0000-4000-8000-000000000001',
    maskRefIds: Array.from({ length: extraRefs }, (_, index) => {
      return `00000000-0000-4000-8000-00000000000${String(index + 2)}`
    }),
    maskMode: {
      transport,
      feather: 0,
      regions: Array.from({ length: areas }, (_, index) => {
        return { index: index + 1, maskId: `mask-${String(index + 1)}`, refIds: [] }
      }),
    },
  }
}

function priceRefs(input: ImageGenerationInput): number {
  const preset = GPT_IMAGE_26_SUNBURST

  return imageQuoteContext(preset, {
    count: input.count,
    aspectRatio: input.aspectRatio,
    resolution: input.resolution,
    quality: input.quality,
    background: input.background,
    references: [],
    inputImages: maskInputImageCount({ preset, input }),
    promptChars: 0,
  }).references
}

/**
 * Images the provider request carries: source, guide or masks, and area refs.
 */
function bodyRefs(params: MaskInputParams): number {
  const { transport, extraRefs, areas } = params
  const references = 1 + extraRefs

  if (transport === 'guide') {
    return references + 1
  }

  if (transport === 'native-union') {
    return references + 1
  }

  return references + areas
}

describe('mask input image estimate', () => {
  it('counts source, guide and refs for the guide transport', () => {
    const params = { transport: 'guide' as const, extraRefs: 2, areas: 2 }

    expect(priceRefs(maskInput(params))).toBe(bodyRefs(params))
  })

  it('counts source, union mask and refs for native union', () => {
    const params = { transport: 'native-union' as const, extraRefs: 1, areas: 3 }

    expect(priceRefs(maskInput(params))).toBe(bodyRefs(params))
  })

  it('counts source, every area mask and refs for native areas', () => {
    const params = { transport: 'native-areas' as const, extraRefs: 1, areas: 3 }

    expect(priceRefs(maskInput(params))).toBe(bodyRefs(params))
  })

  it('keeps the mask fields in the estimate body without the mask data', () => {
    const body = imageEstimateBody(
      {
        ...maskInput({ transport: 'guide', extraRefs: 1, areas: 1 }),
        prompt: 'keep',
        seed: 1,
        complexity: null,
        masks: ['data:image/png;base64,AAAA'],
        maskSourceRecordId: '00000000-0000-4000-8000-000000000099',
      },
      GPT_IMAGE_26_SUNBURST,
    )

    expect(body.maskPrimaryImageId).toBe('00000000-0000-4000-8000-000000000001')
    expect(body.maskRefIds).toHaveLength(1)
    expect(body.maskMode?.transport).toBe('guide')
    expect('masks' in body).toBe(false)
  })
})
