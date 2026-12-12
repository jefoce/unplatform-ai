import { isNil } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { imageComplexityOptions } from '@/core/presets/common/options'
import { findImagePreset, IMAGE_PRESETS } from '@/core/presets/image'
import type { ImageComplexity, ImagePreset } from '@/core/presets/image/types'
import { imageQuoteContext, quote } from '@/core/pricing/quote'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { issueText } from '@/core/validation/common'
import { validateImageSettings } from '@/core/validation/image'
import { imageDefaults, imageDraftForPreset } from '@/features/image-generator/image-draft'
import { buildImageBody } from '@/server/providers/openrouter/images'

import { imagePreset } from './helpers/image-presets'

const FLARE_26 = imagePreset('gpt-image-2.6-flare')

/**
 * Test-only preset that declares complexity. No shipped preset does while
 * the live supported_parameters list is unread.
 */
const COMPLEX_PRESET: ImagePreset = {
  ...FLARE_26,
  id: 'test-complexity-image',
  complexities: imageComplexityOptions(['low', 'medium', 'high']),
  params: [...FLARE_26.params, 'complexity'],
}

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
  ...imageDefaults(COMPLEX_PRESET),
  presetId: COMPLEX_PRESET.id,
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

  it('ships no complexity control on any preset', () => {
    for (const preset of IMAGE_PRESETS) {
      expect(preset.complexities, preset.id).toBeUndefined()
      expect(preset.params, preset.id).not.toContain('complexity')
    }
  })

  it('sends complexity only when declared and set', () => {
    const unset = buildImageBody({
      preset: COMPLEX_PRESET,
      input: input(COMPLEX_PRESET.id, null),
      references: [],
    })

    expect(unset).not.toHaveProperty('complexity')

    const set = buildImageBody({
      preset: COMPLEX_PRESET,
      input: input(COMPLEX_PRESET.id, 'high'),
      references: [],
    })

    expect(set).toHaveProperty('complexity', 'high')

    const gated = buildImageBody({
      preset: FLARE_26,
      input: input(FLARE_26.id, 'high'),
      references: [],
    })

    expect(gated).not.toHaveProperty('complexity')
  })

  it('drops complexity when the next model does not declare it', () => {
    expect(imageDraftForPreset(draft, COMPLEX_PRESET).complexity).toBe('high')
    expect(imageDraftForPreset(draft, FLARE_26).complexity).toBeNull()
    expect(imageDraftForPreset(draft, imagePreset('gpt-image-2')).complexity).toBeNull()
  })

  it('accepts unset complexity and rejects it on a model without the control', () => {
    expect(validateImageSettings(COMPLEX_PRESET, input(COMPLEX_PRESET.id, null))).toEqual([])
    expect(validateImageSettings(COMPLEX_PRESET, input(COMPLEX_PRESET.id, 'medium'))).toEqual([])

    for (const preset of [FLARE_26, imagePreset('gpt-image-2')]) {
      const issues = validateImageSettings(preset, input(preset.id, 'high'))

      expect(issues.map(issueText)).toContain('This model does not take a complexity')
    }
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
