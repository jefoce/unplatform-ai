import { beforeEach, describe, expect, it } from 'vitest'

import { openReferencePicker } from '@/features/image-generator/image-picker'
import { openMaskPrimaryPicker, openMaskRefPicker } from '@/features/image-generator/mask-picker'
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
    expect(request?.generations).toBe('image')
    expect(request?.mode.kind).toBe('pick')
  })

  it('opens toggle mode with a selected strip for mask refs', () => {
    useImageGeneratorStore.setState({ maskPrimaryImageId: 'primary' })

    openMaskRefPicker()

    const request = useMediaPickerStore.getState().request

    expect(request?.mode.kind).toBe('toggle')
    expect(request?.strip?.label).toBe('Mask refs')
  })

  it('blocks extra refs once the mask cap is full', () => {
    const presetMax = 13

    useImageGeneratorStore.setState({
      maskPrimaryImageId: 'primary',
      maskRefIds: Array.from({ length: presetMax }, (_, index) => {
        return `ref-${String(index)}`
      }),
    })

    openMaskRefPicker()

    const request = useMediaPickerStore.getState().request

    if (request?.mode.kind !== 'toggle') {
      throw new Error('expected toggle mode')
    }

    expect(request.mode.canAdd({ id: 'next', kind: 'image' })).not.toBeNull()
  })

  it('routes the reference button to mask refs while mask mode is on', () => {
    useImageGeneratorStore.setState({ maskPrimaryImageId: 'primary' })

    openReferencePicker()

    const request = useMediaPickerStore.getState().request

    expect(request?.strip?.label).toBe('Mask refs')
  })
})
