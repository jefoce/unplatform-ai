import { beforeEach, describe, expect, it } from 'vitest'

import { openReferencePicker } from '@/features/image-generator/image-picker'
import { openMaskPrimaryPicker } from '@/features/image-generator/mask-picker'
import { imageMaskRefMax } from '@/features/image-generator/preset'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { closeMediaPicker, useMediaPickerStore } from '@/features/media-picker/picker/store'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'

beforeEach(() => {
  closeMediaPicker()

  useImageGeneratorStore.setState({
    presetId: SEEDREAM_5_FLASH.id,
    references: [],
    maskPrimaryImageId: null,
    maskRefIds: [],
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
      maskRefIds: Array.from({ length: max }, (_, index) => {
        return `ref-${String(index)}`
      }),
    })

    openReferencePicker()

    const request = useMediaPickerStore.getState().request

    if (request?.mode.kind !== 'toggle') {
      throw new Error('expected toggle mode')
    }

    expect(request.mode.canAdd({ id: 'next', kind: 'image' })).not.toBeNull()
  })
})
