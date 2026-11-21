import { beforeEach, describe, expect, it } from 'vitest'

import { openReferencePicker } from '@/features/image-generator/image-picker'
import { openMaskPrimaryPicker } from '@/features/image-generator/mask-picker'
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

  it('routes the reference button to the normal picker while mask mode is on', () => {
    useImageGeneratorStore.setState({ maskPrimaryImageId: 'primary' })

    openReferencePicker()

    const request = useMediaPickerStore.getState().request

    expect(request?.openerKey).toBe('image:references')
    expect(request?.mode.kind).toBe('toggle')
    expect(request?.single).toBeUndefined()
  })
})
