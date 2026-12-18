// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import { type ImageDraftValues, normalizedImageDraft } from '@/features/image-generator/image-draft'

import { GEMINI_25_FLASH_IMAGE } from '../src/core/presets/image/gemini/gemini-2.5-flash-image'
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
})
