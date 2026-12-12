// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import { maskReferenceIdsOf } from '@/core/mask/input-images'
import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { useImageGeneratorStore } from '@/features/image-generator/store'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'
import { upload } from './helpers/validation-fixtures'

const PRESET = SEEDREAM_5_FLASH

function docWithAreas(areas: MaskDoc['areas']): MaskDoc {
  return {
    schemaVersion: 2,
    primaryImageId: 'primary',
    primaryVersionId: null,
    areas,
  }
}

function area(refId: string, maskFile: string | null): MaskDoc['areas'][number] {
  return {
    id: `area-${refId}`,
    shape: 'brush',
    rect: null,
    maskFile,
    refId,
    refVersionId: null,
    createdAt: '2026-01-01T00:00:00.000Z',
  }
}

function input(overrides: Partial<ImageGenerationInput>): ImageGenerationInput {
  return {
    presetId: PRESET.id,
    prompt: 'p',
    count: 1,
    aspectRatio: '1:1',
    resolution: '1K',
    quality: null,
    background: null,
    references: [],
    seed: null,
    ...overrides,
  }
}

beforeEach(() => {
  useImageGeneratorStore.setState({
    presetId: PRESET.id,
    references: [],
    maskPrimaryImageId: 'primary',
    maskDoc: docWithAreas([area('area-1', 'file-1')]),
    masks: [],
    uploadsById: {},
  })
})

describe('maskReferenceIdsOf', () => {
  it('sends regular refs before the area refs', () => {
    const ids = maskReferenceIdsOf(
      input({
        references: ['regular-1'],
        maskRefIds: ['area-1', 'area-2'],
        maskPrimaryImageId: 'primary',
      }),
      PRESET,
    )

    expect(ids).toEqual(['primary', 'regular-1', 'area-1', 'area-2'])
  })
})

describe('mask mode holds only the mask', () => {
  it('drops the regular refs when a mask starts', () => {
    useImageGeneratorStore.setState({
      references: ['regular-1'],
      maskPrimaryImageId: null,
      maskDoc: null,
    })

    useImageGeneratorStore.getState().setMaskPrimary(upload('next-primary', 'image'))

    const state = useImageGeneratorStore.getState()

    expect(state.references).toEqual([])
    expect(state.maskPrimaryImageId).toBe('next-primary')
  })
})
