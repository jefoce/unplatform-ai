import { beforeEach, describe, expect, it } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'
import { imageInputFromState } from '@/features/image-generator/image-submit-input'
import { useImageGeneratorStore } from '@/features/image-generator/store'

import { GEMINI_25_FLASH_IMAGE } from '../src/core/presets/image/gemini/gemini-2.5-flash-image'
import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'

function upload(id: string): UploadItem {
  return {
    id,
    source: 'file',
    kind: 'image',
    mime: 'image/png',
    ext: 'png',
    originalName: `${id}.png`,
    sizeBytes: 1,
    createdAt: new Date(0).toISOString(),
  }
}

beforeEach(() => {
  useImageGeneratorStore.setState({
    presetId: SEEDREAM_5_FLASH.id,
    references: [],
    maskPrimaryImageId: null,
    maskRefIds: [],
    uploadsById: {},
  })
})

describe('image mask state', () => {
  it('sets the primary and stores its upload', () => {
    const primary = upload('primary')

    useImageGeneratorStore.getState().setMaskPrimary(primary)

    const state = useImageGeneratorStore.getState()

    expect(state.maskPrimaryImageId).toBe('primary')
    expect(state.uploadsById.primary).toEqual(primary)
  })

  it('caps extra refs at the reference cap minus the primary', () => {
    const items = Array.from({ length: 15 }, (_, index) => {
      return upload(`ref-${String(index)}`)
    })

    useImageGeneratorStore.getState().setMaskPrimary(upload('primary'))
    useImageGeneratorStore.getState().addMaskRefs(items)

    expect(useImageGeneratorStore.getState().maskRefIds).toHaveLength(12)
  })

  it('clears the primary and its extra refs in one action', () => {
    useImageGeneratorStore.getState().setMaskPrimary(upload('primary'))
    useImageGeneratorStore.getState().addMaskRefs([upload('extra')])

    useImageGeneratorStore.getState().clearMask()

    const state = useImageGeneratorStore.getState()

    expect(state.maskPrimaryImageId).toBeNull()
    expect(state.maskRefIds).toEqual([])
  })

  it('trims mask refs when the next preset has a smaller cap', () => {
    const items = Array.from({ length: 5 }, (_, index) => {
      return upload(`ref-${String(index)}`)
    })

    useImageGeneratorStore.getState().setMaskPrimary(upload('primary'))
    useImageGeneratorStore.getState().addMaskRefs(items)
    useImageGeneratorStore.getState().setPreset(GEMINI_25_FLASH_IMAGE.id)

    expect(useImageGeneratorStore.getState().maskRefIds).toHaveLength(1)
  })

  it('drops the primary and extra refs when the primary upload is missing', () => {
    useImageGeneratorStore.getState().setMaskPrimary(upload('primary'))
    useImageGeneratorStore.getState().addMaskRefs([upload('extra')])

    useImageGeneratorStore.getState().dropMissingReferences(['primary'])

    const state = useImageGeneratorStore.getState()

    expect(state.maskPrimaryImageId).toBeNull()
    expect(state.maskRefIds).toEqual([])
  })

  it('adds mask ids to the submit body for a capable model', () => {
    const body = imageInputFromState({
      presetId: SEEDREAM_5_FLASH.id,
      prompt: 'a fox',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      maskPrimaryImageId: 'primary',
      maskRefIds: ['extra'],
      seed: null,
    })

    expect(body.maskPrimaryImageId).toBe('primary')
    expect(body.maskRefIds).toEqual(['extra'])
  })

  it('leaves mask ids out for an unknown model', () => {
    const body = imageInputFromState({
      presetId: 'custom.unknown',
      prompt: 'a fox',
      count: 1,
      aspectRatio: '1:1',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      maskPrimaryImageId: 'primary',
      maskRefIds: ['extra'],
      seed: null,
    })

    expect(body.maskPrimaryImageId).toBeUndefined()
    expect(body.maskRefIds).toBeUndefined()
  })
})
