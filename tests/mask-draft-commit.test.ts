import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import type { UploadItem } from '@/core/schemas/upload-item'
import { storeMaskGeneration } from '@/features/image-generator/image-submit'
import { maskCardState } from '@/features/image-generator/mask-card-state'
import { maskRefIdsOf } from '@/features/image-generator/mask-doc'
import { refreshMaskPrompt } from '@/features/image-generator/mask-prompt'
import { useImageGeneratorStore } from '@/features/image-generator/store'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'

const mocks = vi.hoisted(() => {
  return {
    saveMaskFiles: vi.fn(),
    toastError: vi.fn(),
  }
})

vi.mock('@/lib/api/masks', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()

  return { ...actual, saveMaskFiles: mocks.saveMaskFiles }
})

vi.mock('@/lib/notify', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()

  return { ...actual, toastError: mocks.toastError }
})

const RECT = { x: 0.2, y: 0.2, w: 0.3, h: 0.3 }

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

function emptyDoc(): MaskDoc {
  return { schemaVersion: 2, primaryImageId: 'primary', primaryVersionId: null, areas: [] }
}

function seedStore(): void {
  useImageGeneratorStore.setState({
    presetId: SEEDREAM_5_FLASH.id,
    prompt: 'keep the sky',
    maskDoc: emptyDoc(),
    references: [],
    uploadsById: {},
  })
}

beforeEach(() => {
  mocks.saveMaskFiles.mockReset()
  mocks.toastError.mockReset()
  seedStore()
})

describe('mask draft commit', () => {
  it('commits the applied prompt and keeps refs in the mask doc', () => {
    const uploadItem = upload('u1')
    let updates = 0

    const unsubscribe = useImageGeneratorStore.subscribe(() => {
      updates += 1
    })

    useImageGeneratorStore.getState().setMasks({
      masks: ['data:image/png;base64,one'],
      files: ['mask-1'],
      rects: [RECT],
      shapes: ['rect'],
      prompts: ['make it blue'],
      regions: [{ index: 1, maskId: 'mask-1', refIds: ['u1'] }],
      refs: [{ id: 'u1', label: 'Image 2', src: '/api/media/uploads/u1', upload: uploadItem }],
    })

    unsubscribe()

    const next = useImageGeneratorStore.getState()

    expect(updates).toBe(1)
    expect(next.maskDoc?.areas[0]?.prompt).toBe('make it blue')
    expect(next.maskDoc?.areas[0]?.refId).toBe('u1')
    // The draft refs stay in the mask doc so the applied header text is plain and the submit body keeps its mask.
    expect(next.references).toEqual([])
    expect(next.prompt).toContain('make it blue')
    expect(next.prompt).toContain('keep the sky')
  })

  it('keeps the committed doc when the save fails', async () => {
    mocks.saveMaskFiles.mockRejectedValueOnce(new Error('network down'))

    const before = useImageGeneratorStore.getState()

    await storeMaskGeneration({
      masks: ['data:image/png;base64,one'],
      rects: [RECT],
      shapes: ['rect'],
      prompts: ['make it blue'],
      regions: [{ index: 1, maskId: 'mask-1', refIds: [] }],
      refs: [],
    })

    const after = useImageGeneratorStore.getState()

    expect(after.maskDoc).toEqual(before.maskDoc)
    expect(after.prompt).toBe(before.prompt)
    expect(after.references).toEqual(before.references)
    expect(mocks.toastError).toHaveBeenCalled()
  })

  it('builds the prompt bar area line from the committed text', () => {
    const doc: MaskDoc = {
      ...emptyDoc(),
      areas: [
        {
          id: 'area-one',
          shape: 'rect',
          rect: RECT,
          maskFile: 'mask-1',
          refId: null,
          refVersionId: null,
          createdAt: new Date(0).toISOString(),
          prompt: 'make it blue',
        },
      ],
    }

    const prompt = refreshMaskPrompt({
      preset: SEEDREAM_5_FLASH,
      doc,
      uploads: {},
      currentPrompt: 'keep the sky',
    })

    expect(prompt).toContain('keep the sky')
    expect(prompt).toContain('make it blue')
  })
})

describe('mask draft commit before files', () => {
  it('shows the applied area refs before the mask files are saved', async () => {
    const deferred = Promise.withResolvers<string[]>()

    mocks.saveMaskFiles.mockReturnValue(deferred.promise)

    const uploadItem = upload('u1')

    const run = storeMaskGeneration({
      masks: ['data:image/png;base64,one'],
      rects: [RECT],
      shapes: ['rect'],
      prompts: ['make it blue'],
      regions: [{ index: 1, maskId: 'mask-1', refIds: ['u1'] }],
      refs: [{ id: 'u1', label: 'Image 2', src: '/api/media/uploads/u1', upload: uploadItem }],
    })

    const pending = useImageGeneratorStore.getState()
    const card = maskCardState({ maskDoc: pending.maskDoc, presetId: SEEDREAM_5_FLASH.id })

    expect(maskRefIdsOf(pending.maskDoc)).toEqual(['u1'])
    expect(card.linkedRefIds).toEqual(['u1'])

    deferred.resolve(['file-1'])
    await run

    expect(maskRefIdsOf(useImageGeneratorStore.getState().maskDoc)).toEqual(['u1'])
  })
})
