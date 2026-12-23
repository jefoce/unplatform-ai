import { describe, expect, it } from 'vitest'

import { type ImageGenerationInput, ImageInputSchema } from '../src/core/schemas/image-record'
import { validateImageDraftDetails } from '../src/core/validation/image'
import {
  resolveSubmitError,
  SUBMIT_ERROR_ORDER,
  type SubmitErrorFields,
} from '../src/core/validation/submit-error'
import { validateInputDetails } from '../src/core/validation/video'
import { imagePreset } from './helpers/image-presets'
import { input, preset as videoPreset, upload, uploadsOf } from './helpers/validation-fixtures'

const IMAGE_PRESET = imagePreset('gemini-3.1-flash-image')

function imageInput(overrides: Partial<ImageGenerationInput> = {}): ImageGenerationInput {
  return ImageInputSchema.parse({
    presetId: IMAGE_PRESET.id,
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

function fields(overrides: Partial<SubmitErrorFields> = {}): SubmitErrorFields {
  return {
    provider: null,
    reference: null,
    settings: null,
    prompt: null,
    frames: null,
    references: null,
    mentions: null,
    mask: null,
    limit: null,
    price: null,
    submit: null,
    ...overrides,
  }
}

const REASON_BY_KIND = {
  provider: 'provider reason',
  reference: 'Reference 1 is missing. Relink or remove it.',
  settings: 'settings reason',
  prompt: 'Prompt is required',
  frames: 'frames reason',
  references: 'Too many references',
  mentions: '@Image 1 is not attached (0 images)',
  mask: 'Describe area 1',
  limit: '4 images already generating. Wait for one to finish.',
  price: 'Getting price',
  submit: 'submit reason',
} as const satisfies SubmitErrorFields

describe('resolveSubmitError order', () => {
  it('declares one explicit order', () => {
    expect(SUBMIT_ERROR_ORDER).toEqual([
      'provider',
      'reference',
      'settings',
      'prompt',
      'frames',
      'references',
      'mentions',
      'mask',
      'limit',
      'price',
      'submit',
    ])
  })

  it('lets each kind participate in the declared order', () => {
    for (const [index, kind] of SUBMIT_ERROR_ORDER.entries()) {
      const remaining = SUBMIT_ERROR_ORDER.slice(index)

      const candidates = remaining.reduce<SubmitErrorFields>((current, entry) => {
        return { ...current, [entry]: REASON_BY_KIND[entry] }
      }, fields())

      expect(resolveSubmitError(candidates)).toBe(REASON_BY_KIND[kind])
    }
  })
})

describe('resolveSubmitError shared video and image state', () => {
  it('resolves the same named reference reason for video and image with several blockers', () => {
    const uploads = uploadsOf(upload('gone', 'image', { missing: true }))

    const video = validateInputDetails({
      input: input({ prompt: '', references: ['gone'] }),
      uploads,
      preset: videoPreset,
    })

    const image = validateImageDraftDetails({
      preset: IMAGE_PRESET,
      input: imageInput({ prompt: '', references: ['gone'] }),
      uploads,
    })

    const extra = {
      mask: 'Describe area 1',
      limit: '4 images already generating. Wait for one to finish.',
      price: 'Getting price',
    }

    const videoError = resolveSubmitError({ ...fields(extra), ...video.reasons })
    const imageError = resolveSubmitError({ ...fields(extra), ...image.reasons })

    expect(videoError).toBe('Reference 1 is missing. Relink or remove it.')
    expect(imageError).toBe(videoError)
  })

  it('resolves the same prompt reason for video and image without a missing reference', () => {
    const video = validateInputDetails({
      input: input({ prompt: '' }),
      uploads: {},
      preset: videoPreset,
    })

    const image = validateImageDraftDetails({
      preset: IMAGE_PRESET,
      input: imageInput({ prompt: '' }),
      uploads: {},
    })

    expect(resolveSubmitError({ ...fields(), ...video.reasons })).toBe('Prompt is required')
    expect(resolveSubmitError({ ...fields(), ...image.reasons })).toBe('Prompt is required')
  })

  it('maps both text and missing-slot validation issue kinds', () => {
    const uploads = uploadsOf(upload('one', 'image'), upload('two', 'image'))

    const missingSlot = validateImageDraftDetails({
      preset: IMAGE_PRESET,
      input: imageInput({ prompt: '@Image 3', references: ['one', 'two'] }),
      uploads,
    })

    expect(resolveSubmitError({ ...fields(), ...missingSlot.reasons })).toBe(
      '@Image 3 is not attached (2 images)',
    )
  })
})

describe('resolveSubmitError missing frame uploads', () => {
  it('resolves a missing frame upload on the references tab after missing references', () => {
    const frameOnly = validateInputDetails({
      input: input({
        prompt: 'A cat',
        tab: 'references',
        frames: { start: 'start', end: null },
      }),
      uploads: uploadsOf(upload('start', 'image', { missing: true })),
      preset: videoPreset,
    })

    expect(frameOnly.validation.ok).toBe(false)
    expect(frameOnly.validation.errors).toContain('Start frame is missing. Relink or remove it.')

    expect(resolveSubmitError({ ...fields(), ...frameOnly.reasons })).toBe(
      'Start frame is missing. Relink or remove it.',
    )

    const both = validateInputDetails({
      input: input({
        prompt: 'A cat',
        tab: 'references',
        references: ['gone'],
        frames: { start: 'start', end: null },
      }),
      uploads: uploadsOf(
        upload('start', 'image', { missing: true }),
        upload('gone', 'image', { missing: true }),
      ),
      preset: videoPreset,
    })

    expect(resolveSubmitError({ ...fields(), ...both.reasons })).toBe(
      'Reference 1 is missing. Relink or remove it.',
    )
  })
})
