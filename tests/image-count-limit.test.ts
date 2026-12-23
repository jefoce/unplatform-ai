import { describe, expect, it } from 'vitest'

import { IMAGE_COUNT_MAX, IMAGE_RECORD_COUNT_MAX } from '../src/core/constants'
import { planImageCalls } from '../src/core/plan-image-calls'
import { IMAGE_PRESETS } from '../src/core/presets/image'
import { imageCountMax } from '../src/core/presets/image/limits'
import { ImageInputSchema, StoredImageInputSchema } from '../src/core/schemas/image-record'
import { imageItems } from '../src/lib/feed/output-items'
import { imagePreset } from './helpers/image-presets'
import { imageRecord } from './helpers/image-record'

const baseInput = {
  presetId: 'gemini-3.1-flash-image',
  prompt: 'a cat',
  count: 1,
  aspectRatio: '1:1',
  resolution: '1K',
  quality: null,
  background: null,
  references: [],
  seed: null,
}

describe('image count limit', () => {
  it('caps every preset, built-in and custom, at four images', () => {
    for (const preset of IMAGE_PRESETS) {
      expect(imageCountMax(preset), preset.id).toBe(4)
    }

    const custom = { ...imagePreset('gemini-3.1-flash-image'), family: 'custom' as const }

    expect(imageCountMax(custom)).toBe(4)
  })

  it('keeps four as the request cap and ten as the stored record cap', () => {
    expect(IMAGE_COUNT_MAX).toBe(4)
    expect(IMAGE_RECORD_COUNT_MAX).toBe(10)
    expect(ImageInputSchema.safeParse({ ...baseInput, count: 4 }).success).toBe(true)
    expect(ImageInputSchema.safeParse({ ...baseInput, count: 5 }).success).toBe(false)
    expect(StoredImageInputSchema.safeParse({ ...baseInput, count: 10 }).success).toBe(true)
    expect(StoredImageInputSchema.safeParse({ ...baseInput, count: 11 }).success).toBe(false)
  })

  it('splits four images by the preset maxN', () => {
    expect(planImageCalls(4, imagePreset('gemini-3.1-flash-image'))).toEqual([1, 1, 1, 1])
    expect(planImageCalls(4, imagePreset('gpt-image-2'))).toEqual([4])
    expect(planImageCalls(4, imagePreset('seedream-5-0-lite'))).toEqual([1, 1, 1, 1])
  })
})

describe('stored image count', () => {
  it('shows every placeholder for a stored record with ten images', () => {
    const source = imageRecord({
      status: 'submitting',
      input: { count: 10 },
      outputs: [],
    })

    expect(imageItems(source)).toHaveLength(10)
  })
})
