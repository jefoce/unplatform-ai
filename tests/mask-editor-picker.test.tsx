// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'
import { useMaskEditorPicker } from '@/features/tools/mask/use-mask-editor-picker'
import type { MaskEditorRefs } from '@/features/tools/mask/use-mask-editor-refs'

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
