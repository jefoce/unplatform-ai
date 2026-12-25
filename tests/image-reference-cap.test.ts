// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { REFERENCE_ONLY_IMAGES } from '@/features/generator/reference-rules'
import { useReferenceCap } from '@/features/history/selection/use-reference-cap'
import { imageCanAdd, openReferencePicker } from '@/features/image-generator/image-picker'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { closeMediaPicker, useMediaPickerStore } from '@/features/media-picker/picker/store'
import { REFERENCE_ALREADY_ATTACHED } from '@/features/shared/reference-outcome'

import { required } from './helpers/required'
import { upload, uploadsOf } from './helpers/validation-fixtures'

const toast = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('sonner', () => {
  return { toast }
})

const existing = Array.from({ length: 14 }, (_, index) => {
  return upload(`image-cap-${index}`, 'image')
})

beforeEach(() => {
  toast.mockReset()

  useImageGeneratorStore.setState({
    presetId: 'gemini-3.1-flash-image',
    references: existing.map((item) => {
      return item.id
    }),
    uploadsById: uploadsOf(...existing),
  })
})

afterEach(closeMediaPicker)

describe('image reference cap', () => {
  it('reports the shared reason for each blocked image', () => {
    const extra = upload('image-cap-extra', 'image')
    const foreign = upload('video-cap-extra', 'video')

    expect(imageCanAdd(required(existing[0], 'existing image'))).toBe(REFERENCE_ALREADY_ATTACHED)
    expect(imageCanAdd(extra)).toBe('This model takes up to 14 references.')
    expect(imageCanAdd(foreign)).toBe(REFERENCE_ONLY_IMAGES)
  })

  it('clamps a picker add at the preset cap and toasts the skipped count', () => {
    const extra = upload('image-cap-extra', 'image')

    openReferencePicker()

    const request = useMediaPickerStore.getState().request

    if (request?.mode.kind !== 'toggle') {
      throw new Error('expected a toggle picker')
    }

    request.mode.onAdd(extra)

    expect(useImageGeneratorStore.getState().references).toHaveLength(14)

    expect(useImageGeneratorStore.getState().references).not.toContain(extra.id)

    expect(toast).toHaveBeenCalledWith('Skipped 1 file (This model takes up to 14 references.)')
  })

  it('uses the free area-ref slots while a mask is open', () => {
    window.history.replaceState({}, '', '/?tab=image')

    useImageGeneratorStore.setState({
      presetId: 'gemini-3.1-flash-image',
      references: [],
      maskPrimaryImageId: 'mask-primary',
      maskDoc: null,
    })

    const { result } = renderHook(() => {
      return useReferenceCap('image')
    })

    expect(result.current.max).toBe(12)
    expect(result.current.free).toBe(12)
  })
})
