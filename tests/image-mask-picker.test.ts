import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as MaskAreas from '@/core/mask/areas'
import type { MaskDoc } from '@/core/mask/areas'
import { openReferencePicker } from '@/features/image-generator/image-picker'
import { openMaskPrimaryPicker } from '@/features/image-generator/mask-picker'
import { imageMaskRefMax } from '@/features/image-generator/preset'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { closeMediaPicker, useMediaPickerStore } from '@/features/media-picker/picker/store'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'

vi.mock('@/core/mask/areas', async (importOriginal) => {
  const actual = await importOriginal<typeof MaskAreas>()

  return {
    ...actual,
    maskRefUsages: (doc: MaskDoc) => {
      return doc.areas
        .filter((area) => {
          return area.refId !== null
        })
        .map((area) => {
          return { refId: area.refId ?? '', count: 1 }
        })
    },
  }
})

function maskDocOf(refIds: string[]): MaskDoc {
  return {
    schemaVersion: 2,
    primaryImageId: 'primary',
    primaryVersionId: null,
    areas: refIds.map((refId, index) => {
      return {
        id: `area-${String(index)}`,
        shape: 'brush' as const,
        rect: null,
        maskFile: `mask-${String(index)}`,
        refId,
        refVersionId: null,
        createdAt: new Date(0).toISOString(),
      }
    }),
  }
}

beforeEach(() => {
  closeMediaPicker()

  useImageGeneratorStore.setState({
    presetId: SEEDREAM_5_FLASH.id,
    references: [],
    maskPrimaryImageId: null,
    maskDoc: null,
    uploadsById: {},
  })
})

describe('mask picker modes', () => {
  it('opens a single image pick for the mask primary', () => {
    openMaskPrimaryPicker()

    const request = useMediaPickerStore.getState().request

    expect(request?.kinds).toEqual(['image'])
    expect(request?.single).toBe(true)
    expect(request?.generations).toBe('image')
    expect(request?.mode.kind).toBe('pick')
  })

  it('adds extra refs through the normal reference picker', () => {
    useImageGeneratorStore.setState({ maskPrimaryImageId: 'primary' })

    openReferencePicker()

    const request = useMediaPickerStore.getState().request

    expect(request?.openerKey).toBe('image:mask:refs')
    expect(request?.kinds).toEqual(['image'])
    expect(request?.mode.kind).toBe('toggle')
    expect(request?.single).toBeUndefined()
  })

  it('blocks extra refs at the mask cap minus the primary slot', () => {
    const max = imageMaskRefMax(SEEDREAM_5_FLASH)

    useImageGeneratorStore.setState({
      maskPrimaryImageId: 'primary',
      maskDoc: maskDocOf(
        Array.from({ length: max }, (_, index) => {
          return `ref-${String(index)}`
        }),
      ),
    })

    openReferencePicker()

    const request = useMediaPickerStore.getState().request

    if (request?.mode.kind !== 'toggle') {
      throw new Error('expected toggle mode')
    }

    expect(request.mode.canAdd({ id: 'next', kind: 'image' })).not.toBeNull()
  })
})
