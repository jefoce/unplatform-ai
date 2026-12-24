// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskArea, MaskDoc } from '@/core/mask/areas'
import type { UploadItem } from '@/core/schemas/upload-item'
import { clearImageDraft } from '@/features/image-generator/clear-image-draft'
import { refreshMaskPrompt, startMaskPrompt } from '@/features/image-generator/mask-prompt'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { type MaskRefItem, useMaskRefsStore } from '@/features/shared/mask-refs-store'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'
import { imagePreset } from './helpers/image-presets'
import { upload, uploadsOf } from './helpers/normalize-fixtures'

const deleteMaskFiles = vi.hoisted(() => {
  return vi.fn(async () => {})
})

vi.mock('@/lib/api/masks', () => {
  return { deleteMaskFiles }
})

const PRIMARY_ID = 'primary-upload'
const REF_ONE = 'ref-one'
const REF_TWO = 'ref-two'

function areaOf(id: string, maskFile: string, refId: string, prompt: string): MaskArea {
  return {
    id,
    shape: 'brush',
    rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
    refId,
    refVersionId: null,
    prompt,
    maskFile,
    createdAt: new Date(0).toISOString(),
  }
}

function docOf(): MaskDoc {
  return {
    schemaVersion: 2,
    primaryImageId: PRIMARY_ID,
    primaryVersionId: null,
    areas: [
      areaOf('area-one', 'mask-one', REF_ONE, 'first area text'),
      areaOf('area-two', 'mask-two', REF_TWO, 'second area text'),
    ],
  }
}

function refItem(id: string, uploadItem: UploadItem): MaskRefItem {
  return { id, label: id, src: `/api/media/${id}`, upload: uploadItem }
}

beforeEach(() => {
  deleteMaskFiles.mockClear()
  const preset = imagePreset(SEEDREAM_5_FLASH.id)
  const doc = docOf()

  const uploads = uploadsOf(
    upload(PRIMARY_ID, 'image'),
    upload(REF_ONE, 'image'),
    upload(REF_TWO, 'image'),
  )

  const prompt = startMaskPrompt({ preset, doc, uploads, userText: 'the user text' })

  useMaskRefsStore.setState({
    items: [refItem(REF_ONE, upload(REF_ONE, 'image')), refItem(REF_TWO, upload(REF_TWO, 'image'))],
  })

  useMaskRegionsStore.setState({ regions: [] })

  useImageGeneratorStore.setState({
    presetId: preset.id,
    prompt,
    references: [],
    uploadsById: uploads,
    maskPrimaryImageId: PRIMARY_ID,
    maskSourceRecordId: 'record-one',
    maskDoc: doc,
    maskMode: undefined,
    masks: ['mask-one', 'mask-two'],
    maskSavedPrompt: prompt,
  })
})

describe('clear image draft mask undo', () => {
  it('restores refs and prompt lines so removing an area drops its old line', () => {
    const { undo } = clearImageDraft()

    undo()

    expect(
      useMaskRefsStore.getState().items.map((item) => {
        return item.id
      }),
    ).toEqual([REF_ONE, REF_TWO])

    const restored = useImageGeneratorStore.getState()
    const preset = imagePreset(SEEDREAM_5_FLASH.id)

    const remaining: MaskDoc = {
      ...docOf(),
      areas: docOf().areas.slice(1),
    }

    const nextPrompt = refreshMaskPrompt({
      preset,
      doc: remaining,
      uploads: restored.uploadsById,
      currentPrompt: restored.prompt,
    })

    expect(nextPrompt).not.toContain('first area text')
    expect(nextPrompt).toContain('second area text')
  })
})

describe('clear image draft files', () => {
  it('deletes the files once the offer ends, and undo does nothing after that', () => {
    const { undo, finalize } = clearImageDraft()

    expect(deleteMaskFiles).not.toHaveBeenCalled()

    finalize()
    finalize()
    undo()

    expect(deleteMaskFiles).toHaveBeenCalledTimes(1)
    expect(deleteMaskFiles).toHaveBeenCalledWith(['mask-one', 'mask-two'])
    expect(useImageGeneratorStore.getState().maskDoc).toBeNull()
  })

  it('keeps the files after an undo', () => {
    const { undo, finalize } = clearImageDraft()

    undo()
    finalize()

    expect(deleteMaskFiles).not.toHaveBeenCalled()
    expect(useImageGeneratorStore.getState().maskDoc?.areas).toHaveLength(2)
  })

  it('finalizes the first clear on the second, and the old undo leaves the new one alone', () => {
    const first = clearImageDraft()

    const secondDoc: MaskDoc = {
      ...docOf(),
      areas: [areaOf('area-three', 'mask-three', REF_ONE, 'third')],
    }

    useImageGeneratorStore.setState({ maskPrimaryImageId: PRIMARY_ID, maskDoc: secondDoc })
    const second = clearImageDraft()

    expect(deleteMaskFiles).toHaveBeenCalledTimes(1)
    expect(deleteMaskFiles).toHaveBeenCalledWith(['mask-one', 'mask-two'])

    first.undo()
    expect(useImageGeneratorStore.getState().maskDoc).toBeNull()

    second.undo()
    expect(useImageGeneratorStore.getState().maskDoc).toEqual(secondDoc)
    expect(deleteMaskFiles).toHaveBeenCalledTimes(1)
  })
})
