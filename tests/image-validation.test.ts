import { describe, expect, it } from 'vitest'

import { SEED_MAX } from '../src/core/constants'
import { type ImageGenerationInput, ImageInputSchema } from '../src/core/schemas/image-record'
import { issueText, type ValidationIssue } from '../src/core/validation/common'
import {
  validateImageDraft,
  validateImageInput,
  validateImagePrompt,
  validateImageSettings,
} from '../src/core/validation/image'
import { imagePreset } from './helpers/image-presets'
import { upload, uploadsOf } from './helpers/validation-fixtures'

const issue = (text: string): ValidationIssue => {
  return { type: 'text', text }
}

const base = (overrides: Partial<ImageGenerationInput> = {}): ImageGenerationInput => {
  return ImageInputSchema.parse({
    presetId: 'gemini-3.1-flash-image',
    prompt: 'a cat',
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: null,
    references: [],
    seed: null,
    ...overrides,
  })
}

function seedInput(seed: number) {
  return {
    presetId: 'gemini-3.1-flash-image',
    prompt: 'a cat',
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: null,
    references: [],
    seed,
  }
}

describe('ImageInputSchema seed bounds', () => {
  it('accepts zero and the maximum', () => {
    expect(ImageInputSchema.safeParse(seedInput(0)).success).toBe(true)
    expect(ImageInputSchema.safeParse(seedInput(SEED_MAX)).success).toBe(true)
  })

  it('rejects a negative, fractional or too-large seed', () => {
    expect(ImageInputSchema.safeParse(seedInput(-1)).success).toBe(false)
    expect(ImageInputSchema.safeParse(seedInput(1.5)).success).toBe(false)
    expect(ImageInputSchema.safeParse(seedInput(SEED_MAX + 1)).success).toBe(false)
  })
})

describe('validateImageInput split', () => {
  it('keeps an empty prompt out of the settings check', () => {
    const preset = imagePreset('gemini-3.1-flash-image')

    expect(validateImageSettings(preset, base({ prompt: '' }))).toEqual([])
    expect(validateImagePrompt(preset, '')).toEqual([issue('Prompt is required')])
  })
})

describe('validateImageInput preset gaps', () => {
  it('accepts the default input on a controller model', () => {
    const preset = imagePreset('gemini-3.1-flash-image')

    expect(validateImageInput(preset, base())).toEqual([])
  })

  it('rejects a resolution on a model without the control', () => {
    const preset = imagePreset('gemini-2.5-flash-image')

    expect(validateImageInput(preset, base())).toEqual([
      issue('This model does not take a resolution'),
    ])

    expect(validateImageInput(preset, base({ resolution: null }))).toEqual([])
  })

  it('rejects every control a model does not expose', () => {
    const seedream = imagePreset('seedream-5-0-lite')

    const valid = base({ resolution: '2K', quality: null, background: null })

    expect(validateImageInput(seedream, valid)).toEqual([])

    expect(validateImageInput(seedream, { ...valid, background: 'auto' })).toEqual([
      issue('This model does not take a background'),
    ])

    expect(validateImageInput(seedream, { ...valid, quality: 'high' })).toEqual([
      issue('This model does not take a quality'),
    ])
  })

  it('rejects a seed that is not a whole number', () => {
    const seedream = imagePreset('seedream-5-0-pro')
    const valid = base({ resolution: '1K', background: 'auto' })

    expect(validateImageInput(seedream, { ...valid, seed: 1.5 })).toEqual([issue('Invalid seed')])
    expect(validateImageInput(seedream, { ...valid, seed: 0 })).toEqual([])
  })

  it('rejects too many references for the preset', () => {
    const gemini = imagePreset('gemini-2.5-flash-image')
    const references = ['a', 'b', 'c', 'd']

    expect(validateImageInput(gemini, base({ resolution: null, references }))).toEqual([
      issue('Too many references'),
    ])
  })

  it('accepts the preset max count up to ten and rejects one more', () => {
    const preset = imagePreset('muse-image-2')
    const valid = base({ resolution: null })

    expect(validateImageInput(preset, { ...valid, count: 10 })).toEqual([])

    expect(validateImageInput(preset, { ...valid, count: 11 })).toEqual([
      issue('Invalid image count'),
    ])
  })

  it('rejects a count above a single-image preset', () => {
    const preset = imagePreset('gemini-3.1-flash-image')

    expect(validateImageInput(preset, base({ count: 2 }))).toEqual([issue('Invalid image count')])
  })
})

describe('custom image requirements', () => {
  it('accepts an empty prompt when the model marks it optional', () => {
    const preset = { ...imagePreset('gemini-3.1-flash-image'), promptOptional: true }

    expect(validateImagePrompt(preset, '')).toEqual([])
    expect(validateImageInput(preset, base({ prompt: '' }))).toEqual([])
  })

  it('requires the configured image references', () => {
    const preset = {
      ...imagePreset('gemini-3.1-flash-image'),
      referencesRequired: { image: 1, video: 0, audio: 0 },
    }

    expect(validateImageInput(preset, base())).toEqual([
      issue('This model needs 1 image reference'),
    ])
  })

  it('counts the mask primary as the required image reference', () => {
    const preset = {
      ...imagePreset('gemini-3.1-flash-image'),
      referencesRequired: { image: 1, video: 0, audio: 0 },
    }

    expect(validateImageInput(preset, base({ maskPrimaryImageId: 'mask-1' }))).toEqual([])
  })
})

describe('image missing references', () => {
  it('names a missing reference at its input position', () => {
    const preset = imagePreset('gemini-3.1-flash-image')

    const deleted = validateImageDraft({
      preset,
      input: base({ references: ['gone'] }),
      uploads: uploadsOf(upload('gone', 'image', { missing: true })),
    })

    const absent = validateImageDraft({
      preset,
      input: base({ references: ['absent'] }),
      uploads: {},
    })

    expect(deleted.map(issueText)).toContain('Reference 1 is missing. Relink or remove it.')
    expect(absent.map(issueText)).toContain('Reference 1 is missing. Relink or remove it.')
  })

  it('uses the video phrasing for the second reference', () => {
    const preset = imagePreset('gemini-3.1-flash-image')

    const issues = validateImageDraft({
      preset,
      input: base({ references: ['ok', 'gone'] }),
      uploads: uploadsOf(upload('ok', 'image'), upload('gone', 'image', { missing: true })),
    })

    expect(issues.map(issueText)).toContain('Reference 2 is missing. Relink or remove it.')
  })
})
