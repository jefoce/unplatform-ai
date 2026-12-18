// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import {
  imageOptionChangeNotes,
  normalizedImageDraft,
} from '@/features/image-generator/image-draft'
import type { ImageDraftValues } from '@/features/image-generator/image-draft-types'

import { GEMINI_25_FLASH_IMAGE } from '../src/core/presets/image/gemini/gemini-2.5-flash-image'
import { GEMINI_NANO_BANANA_21 } from '../src/core/presets/image/gemini/gemini-nano-banana-2.1'
import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'

const mocks = vi.hoisted(() => {
  return { toast: vi.fn() }
})

vi.mock('sonner', () => {
  return { toast: mocks.toast }
})

function maskDoc(): MaskDoc {
  return {
    schemaVersion: 2,
    primaryImageId: 'mask-primary',
    primaryVersionId: null,
    areas: [],
  }
}

function draft(): ImageDraftValues {
  return {
    presetId: SEEDREAM_5_FLASH.id,
    prompt: 'keep the mask',
    count: 1,
    aspectRatio: '1:1',
    resolution: null,
    quality: null,
    background: null,
    references: ['regular-1'],
    maskPrimaryImageId: 'mask-primary',
    maskSourceRecordId: null,
    maskDoc: maskDoc(),
    seed: null,
  }
}

describe('mask draft migration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('keeps the mask and drops the regular refs on load', () => {
    const next = normalizedImageDraft(draft())

    expect(next.maskPrimaryImageId).toBe('mask-primary')
    expect(next.maskDoc).not.toBeNull()
    expect(next.references).toEqual([])
    expect(mocks.toast).toHaveBeenCalledWith('References were removed from the mask draft.')
  })

  it('stays quiet when the draft has no regular refs', () => {
    const next = normalizedImageDraft({ ...draft(), references: [] })

    expect(next.references).toEqual([])
    expect(mocks.toast).not.toHaveBeenCalled()
  })

  it('notes quality and background removed by the preset', () => {
    const next = normalizedImageDraft({
      ...draft(),
      presetId: GEMINI_25_FLASH_IMAGE.id,
      quality: 'high',
      background: 'transparent',
      references: [],
      maskPrimaryImageId: null,
      maskDoc: null,
    })

    expect(next.quality).toBeNull()
    expect(next.background).toBeNull()
    expect(mocks.toast).toHaveBeenCalledWith('Quality removed · Background removed')
  })

  it('notes resolution, aspect, seed and trimmed references on restore', () => {
    const references = Array.from({ length: 16 }, (_, index) => {
      return `ref-${index}`
    })

    const next = normalizedImageDraft({
      ...draft(),
      presetId: GEMINI_NANO_BANANA_21.id,
      aspectRatio: 'auto',
      resolution: '512',
      seed: 42,
      references,
      maskPrimaryImageId: null,
      maskDoc: null,
    })

    expect(next.aspectRatio).toBe(GEMINI_NANO_BANANA_21.defaultAspectRatio)
    expect(next.resolution).toBe(GEMINI_NANO_BANANA_21.defaultResolution)
    expect(next.seed).toBeNull()
    expect(next.references).toHaveLength(GEMINI_NANO_BANANA_21.referenceMax)
    expect(mocks.toast).toHaveBeenCalledWith(expect.stringContaining('Resolution set to 1K'))
    expect(mocks.toast).toHaveBeenCalledWith(expect.stringContaining('Aspect set to 1:1'))
    expect(mocks.toast).toHaveBeenCalledWith(expect.stringContaining('Seed removed'))
    expect(mocks.toast).toHaveBeenCalledWith(expect.stringContaining('Removed 2 image references'))
  })

  it('notes removed complexity when the next preset has none', () => {
    const before = {
      ...draft(),
      complexity: 'high' as const,
      references: [],
      maskPrimaryImageId: null,
      maskDoc: null,
    }

    const after = { ...before, complexity: null }

    expect(imageOptionChangeNotes(before, after)).toEqual(['Complexity removed'])
  })
})
