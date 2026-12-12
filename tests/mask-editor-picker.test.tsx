// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'
import { openMaskPrimaryPicker } from '@/features/image-generator/mask-picker'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { closeMediaPicker, useMediaPickerStore } from '@/features/media-picker/picker/store'
import { useMaskEditorPicker } from '@/features/tools/mask/use-mask-editor-picker'
import type { MaskEditorRefs } from '@/features/tools/mask/use-mask-editor-refs'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'

const mocks = vi.hoisted(() => {
  return {
    createUpload: vi.fn(),
  }
})

vi.mock('@/lib/api/images', () => {
  return { createImageOutputUpload: mocks.createUpload }
})

function upload(id: string): UploadItem {
  return {
    id,
    source: 'file',
    kind: 'image',
    mime: 'image/png',
    ext: 'png',
    originalName: `${id}.png`,
    sizeBytes: 0,
    width: 64,
    height: 64,
    createdAt: new Date(0).toISOString(),
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.createUpload.mockResolvedValue(upload('v3-upload'))
  closeMediaPicker()
})

describe('mask editor picker', () => {
  it('adds the selected version, not the cover', async () => {
    const onAdd = vi.fn()

    const refs: MaskEditorRefs = {
      items: [],
      max: 4,
      modelSwitch: null,
      hasBridge: false,
      add: vi.fn(),
      remove: vi.fn(),
      replace: vi.fn(),
      switchModel: vi.fn(),
    }

    const { result } = renderHook(() => {
      return useMaskEditorPicker({ refs, onAdd, onUnassign: vi.fn() })
    })

    result.current.output?.onAdd?.({
      recordId: 'r1',
      outputId: 'cover-output',
      recordKind: 'image',
      favorite: false,
      versionId: 'v3',
    })

    await vi.waitFor(() => {
      expect(onAdd).toHaveBeenCalled()
    })

    expect(mocks.createUpload).toHaveBeenCalledWith({
      recordId: 'r1',
      outputId: 'cover-output',
      versionId: 'v3',
    })
  })
})

describe('mask primary picker', () => {
  it('uploads the selected version, not the cover', async () => {
    useImageGeneratorStore.setState({
      presetId: SEEDREAM_5_FLASH.id,
      maskPrimaryImageId: null,
    })

    openMaskPrimaryPicker()

    useMediaPickerStore.getState().request?.output?.onPick?.({
      recordId: 'r1',
      outputId: 'cover-output',
      recordKind: 'image',
      favorite: false,
      versionId: 'v2',
    })

    await vi.waitFor(() => {
      expect(mocks.createUpload).toHaveBeenCalled()
    })

    expect(mocks.createUpload).toHaveBeenCalledWith({
      recordId: 'r1',
      outputId: 'cover-output',
      versionId: 'v2',
    })
  })
})
