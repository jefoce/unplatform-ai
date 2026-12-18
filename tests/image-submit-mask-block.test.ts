// @vitest-environment jsdom
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import { setRuntimeImagePresets } from '@/core/presets/image'
import { GEMINI_25_FLASH_IMAGE } from '@/core/presets/image/gemini/gemini-2.5-flash-image'
import { SEEDREAM_5_FLASH } from '@/core/presets/image/seedream/seedream-5-0-flash'
import type { ImagePreset } from '@/core/presets/image/types'
import { submitImageDraft } from '@/features/image-generator/image-submit'
import { useImageGeneratorStore } from '@/features/image-generator/store'

const mocks = vi.hoisted(() => {
  const toast = Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() })

  return { toast, createImage: vi.fn(), loadMaskFiles: vi.fn() }
})

vi.mock('sonner', () => {
  return { toast: mocks.toast }
})

vi.mock('@/lib/api/images', () => {
  return { createImage: mocks.createImage }
})

vi.mock('@/lib/api/endpoints-status', () => {
  return {
    freshPresetReason: vi.fn(async () => {
      return null
    }),
  }
})

vi.mock('@/lib/api/credits', () => {
  return {
    refreshCredits: vi.fn(async () => {
      return null
    }),
  }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return {
    refreshImages: vi.fn(async () => {
      return null
    }),
  }
})

vi.mock('@/features/shared/request-notifications', () => {
  return { requestNotifications: vi.fn() }
})

vi.mock('@/lib/api/masks', () => {
  return { loadMaskFiles: mocks.loadMaskFiles, deleteMaskFiles: vi.fn(async () => {}) }
})

const PNG = 'data:image/png;base64,AAAA'

const NO_ROOM_PRESET: ImagePreset = {
  ...SEEDREAM_5_FLASH,
  id: 'test-mask-no-room',
  title: 'Test no room',
  referenceMax: 1,
}

function docOf(): MaskDoc {
  const createdAt = new Date(0).toISOString()

  return {
    schemaVersion: 2,
    primaryImageId: 'primary',
    primaryVersionId: null,
    areas: [
      {
        id: 'area-a',
        shape: 'brush',
        rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
        maskFile: 'area-a',
        refId: null,
        refVersionId: null,
        createdAt,
      },
    ],
  }
}

function baseState(presetId: string): void {
  useImageGeneratorStore.setState({
    presetId,
    prompt: 'a cat',
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: null,
    complexity: null,
    references: [],
    seed: null,
    maskPrimaryImageId: null,
    maskSourceRecordId: null,
    maskDoc: null,
    masks: [],
  })
}

beforeEach(() => {
  mocks.createImage.mockReset()
  mocks.createImage.mockResolvedValue({ id: 'created-image' })
  mocks.loadMaskFiles.mockReset()
  mocks.toast.mockReset()
  mocks.toast.success.mockReset()
  mocks.toast.error.mockReset()
  setRuntimeImagePresets([NO_ROOM_PRESET])
  baseState(SEEDREAM_5_FLASH.id)
})

afterAll(() => {
  setRuntimeImagePresets([])
})

describe('mask draft submit', () => {
  it('blocks a mask draft on a model that cannot take it', async () => {
    const doc = docOf()

    useImageGeneratorStore.setState({
      presetId: NO_ROOM_PRESET.id,
      maskPrimaryImageId: 'primary',
      maskDoc: doc,
      masks: [PNG],
    })

    await submitImageDraft()

    expect(mocks.createImage).not.toHaveBeenCalled()
    expect(mocks.toast.error).toHaveBeenCalledTimes(1)
    expect(String(mocks.toast.error.mock.calls[0]?.[0])).toContain('mask')

    const state = useImageGeneratorStore.getState()

    expect(state.maskPrimaryImageId).toBe('primary')
    expect(state.maskDoc).toEqual(doc)
  })

  it('restores a reloaded draft before the block check', async () => {
    useImageGeneratorStore.setState({
      presetId: SEEDREAM_5_FLASH.id,
      maskPrimaryImageId: 'primary',
      maskDoc: docOf(),
      masks: [],
    })

    mocks.loadMaskFiles.mockResolvedValue([PNG])

    await submitImageDraft()

    expect(mocks.loadMaskFiles).toHaveBeenCalledWith(['area-a'])
    expect(mocks.toast.error).not.toHaveBeenCalled()
    expect(mocks.createImage).toHaveBeenCalledTimes(1)

    const [body] = mocks.createImage.mock.calls[0] ?? []

    expect(body?.masks).toEqual([PNG])
  })

  it('still submits a plain draft on the same model', async () => {
    baseState(NO_ROOM_PRESET.id)

    await submitImageDraft()

    expect(mocks.createImage).toHaveBeenCalledTimes(1)

    const [body] = mocks.createImage.mock.calls[0] ?? []

    expect(body?.maskPrimaryImageId).toBeUndefined()
  })

  it('notes removed image options on submit and sends normalized values', async () => {
    baseState(GEMINI_25_FLASH_IMAGE.id)

    useImageGeneratorStore.setState({
      aspectRatio: 'auto',
      resolution: '2K',
      quality: 'high',
      background: 'transparent',
      complexity: 'high',
      seed: 42,
    })

    await submitImageDraft()

    expect(mocks.toast).toHaveBeenCalledWith(
      'Resolution set to none · Aspect set to 1:1 · Seed removed · Complexity removed · Quality removed · Background removed',
    )

    const [body] = mocks.createImage.mock.calls[0] ?? []

    expect(body?.seed).toBeNull()
    expect(body?.quality).toBeNull()
    expect(body?.background).toBeNull()
    expect(body?.complexity).toBeNull()
  })
})
