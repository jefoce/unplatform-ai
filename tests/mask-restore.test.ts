// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import type { UploadItem } from '@/core/schemas/upload-item'
import { restoreMaskDraft } from '@/features/image-generator/mask-draft'
import { useImageGeneratorStore } from '@/features/image-generator/store'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'

const files = vi.hoisted(() => {
  return {
    loadMaskFiles: vi.fn(),
  }
})

const toasts = vi.hoisted(() => {
  return {
    toast: vi.fn(),
  }
})

vi.mock('@/lib/api/masks', () => {
  return {
    loadMaskFiles: files.loadMaskFiles,
    deleteMaskFiles: vi.fn(async () => {}),
  }
})

vi.mock('sonner', () => {
  return {
    toast: toasts.toast,
    Toaster: () => {
      return null
    },
  }
})

const PNG = 'data:image/png;base64,AAAA'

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

function docOf(): MaskDoc {
  const createdAt = new Date(0).toISOString()

  return {
    schemaVersion: 2,
    primaryImageId: 'primary',
    primaryVersionId: null,
    areas: [
      {
        id: 'file-a',
        shape: 'brush',
        rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
        maskFile: 'file-a',
        refId: null,
        refVersionId: null,
        createdAt,
      },
      {
        id: 'file-b',
        shape: 'brush',
        rect: { x: 0.5, y: 0.5, w: 0.2, h: 0.2 },
        maskFile: 'file-b',
        refId: 'ref-1',
        refVersionId: null,
        createdAt,
      },
    ],
  }
}

function rectDocOf(): MaskDoc {
  const createdAt = new Date(0).toISOString()

  return {
    schemaVersion: 2,
    primaryImageId: 'primary',
    primaryVersionId: null,
    areas: [
      {
        id: 'file-a',
        shape: 'rect',
        rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
        maskFile: 'file-a',
        refId: null,
        refVersionId: null,
        createdAt,
      },
    ],
  }
}

function loadAll(ids: string[]): Promise<Array<string | null>> {
  return Promise.resolve(
    ids.map(() => {
      return PNG
    }),
  )
}

function loadMissingB(ids: string[]): Promise<Array<string | null>> {
  return Promise.resolve(
    ids.map((id) => {
      if (id === 'file-b') {
        return null
      }

      return PNG
    }),
  )
}

beforeEach(() => {
  useImageGeneratorStore.setState({
    presetId: SEEDREAM_5_FLASH.id,
    references: [],
    maskPrimaryImageId: null,
    maskDoc: null,
    masks: [],
    uploadsById: {},
  })

  files.loadMaskFiles.mockReset()
  toasts.toast.mockReset()
})

describe('mask restore', () => {
  it('restores the saved layers and refs', async () => {
    files.loadMaskFiles.mockImplementation(loadAll)

    useImageGeneratorStore.getState().restoreMask({
      doc: docOf(),
      primaryImageId: 'primary',
      sourceRecordId: 'card-1',
      prompt: 'Area 2 (right, x 50–70%, y 50–70%): blend it',
      masks: [],
      uploads: [upload('primary'), upload('ref-1')],
    })

    await restoreMaskDraft()

    const state = useImageGeneratorStore.getState()

    expect(state.maskPrimaryImageId).toBe('primary')
    expect(state.maskSourceRecordId).toBe('card-1')
    expect(state.masks).toHaveLength(2)
    expect(state.maskDoc?.areas).toHaveLength(2)
    expect(state.maskDoc?.areas[1]?.refId).toBe('ref-1')
    expect(state.uploadsById['ref-1']).toBeDefined()
    expect(state.prompt).toContain('blend it')
  })

  it('keeps a rect area shaped as a box on reload', async () => {
    files.loadMaskFiles.mockImplementation(loadAll)

    useImageGeneratorStore.getState().restoreMask({
      doc: rectDocOf(),
      primaryImageId: 'primary',
      sourceRecordId: null,
      prompt: '',
      masks: [],
      uploads: [upload('primary')],
    })

    await restoreMaskDraft()

    expect(useImageGeneratorStore.getState().maskDoc?.areas[0]?.shape).toBe('rect')
  })

  it('drops the missing layer and names it in one toast', async () => {
    files.loadMaskFiles.mockImplementation(loadMissingB)

    useImageGeneratorStore.getState().restoreMask({
      doc: docOf(),
      primaryImageId: 'primary',
      sourceRecordId: null,
      prompt: '',
      masks: [],
      uploads: [upload('primary'), upload('ref-1')],
    })

    await restoreMaskDraft()

    expect(useImageGeneratorStore.getState().maskDoc?.areas).toHaveLength(1)
    expect(toasts.toast).toHaveBeenCalledTimes(1)
    expect(String(toasts.toast.mock.calls[0]?.[0])).toContain('area 2')
  })
})
