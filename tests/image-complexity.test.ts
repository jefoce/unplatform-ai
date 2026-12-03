import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { imageComplexityOptions } from '@/core/presets/common/options'
import { findImagePreset } from '@/core/presets/image'
import type { ImageComplexity } from '@/core/presets/image/types'
import { imageQuoteContext, quote } from '@/core/pricing/quote'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { issueText } from '@/core/validation/common'
import { validateImageSettings } from '@/core/validation/image'
import { imageDefaults, imageDraftForPreset } from '@/features/image-generator/image-draft'
import { buildImageBody } from '@/server/providers/openrouter/images'

import { imagePreset } from './helpers/image-presets'

const FLARE_26 = imagePreset('gpt-image-2.6-flare')

function input(id: string, complexity: ImageComplexity | null): ImageGenerationInput {
  return {
    presetId: id,
    prompt: 'a cat',
    count: 1,
    aspectRatio: '1:1',
    resolution: null,
    quality: 'auto',
    background: 'auto',
    complexity,
    references: [],
    seed: null,
  }
}

const draft = {
  ...imageDefaults(FLARE_26),
  presetId: FLARE_26.id,
  prompt: 'a cat',
  references: [],
  complexity: 'high' as const,
  maskDoc: null,
}

describe('image complexity', () => {
  it('labels the three levels', () => {
    expect(imageComplexityOptions(['low', 'medium', 'high'])).toEqual([
      { value: 'low', label: 'Low' },
      { value: 'medium', label: 'Medium' },
      { value: 'high', label: 'High' },
    ])
  })

  it('declares complexity only on the 2.6 models', () => {
    expect(
      FLARE_26.complexities?.map((option) => {
        return option.value
      }),
    ).toEqual(['low', 'medium', 'high'])

    expect(FLARE_26.params).toContain('complexity')
    expect(imagePreset('gpt-image-2.5-flare').complexities).toBeUndefined()
  })

  it('sends complexity only when set and supported', () => {
    const unset = buildImageBody({
      preset: FLARE_26,
      input: input(FLARE_26.id, null),
      references: [],
    })

    expect(unset).not.toHaveProperty('complexity')

    const set = buildImageBody({
      preset: FLARE_26,
      input: input(FLARE_26.id, 'high'),
      references: [],
    })

    expect(set).toHaveProperty('complexity', 'high')

    const older = buildImageBody({
      preset: imagePreset('gpt-image-2'),
      input: input('gpt-image-2', 'high'),
      references: [],
    })

    expect(older).not.toHaveProperty('complexity')
  })

  it('drops complexity when the next model does not declare it', () => {
    expect(imageDraftForPreset(draft, FLARE_26).complexity).toBe('high')
    expect(imageDraftForPreset(draft, imagePreset('gpt-image-2')).complexity).toBeNull()
  })

  it('accepts unset complexity and rejects it on a model without the control', () => {
    expect(validateImageSettings(FLARE_26, input(FLARE_26.id, null))).toEqual([])
    expect(validateImageSettings(FLARE_26, input(FLARE_26.id, 'medium'))).toEqual([])

    const issues = validateImageSettings(imagePreset('gpt-image-2'), input('gpt-image-2', 'high'))

    expect(issues.map(issueText)).toContain('This model does not take a complexity')
  })
})

describe('deprecated image presets', () => {
  it('keeps the 2.5 title and price for history', () => {
    const preset = imagePreset('gpt-image-2.5-flare')

    expect(findImagePreset('gpt-image-2.5-flare')).not.toBeNull()
    expect(preset.title).toBe('GPT Image 2.5 Flare')
    expect(preset.deprecated).toBe(true)

    const result = quote({
      preset,
      binding: preset.bindings[0],
      ctx: imageQuoteContext(preset, {
        count: 1,
        aspectRatio: '1:1',
        resolution: null,
        quality: 'auto',
        background: 'auto',
        references: [],
        promptChars: 10,
      }),
    })

    if (isNil(result)) {
      throw new Error('image preset has no matching price rule')
    }

    expect(result.total).toBeGreaterThan(0)
  })
})
