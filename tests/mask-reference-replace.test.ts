// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import type { UploadItem } from '@/core/schemas/upload-item'
import { applyImageOutputReference } from '@/features/generator/media-actions'
import { useGeneratorStore } from '@/features/generator/store/store'
import { imageReferenceMax } from '@/features/image-generator/preset'
import { useImageGeneratorStore } from '@/features/image-generator/store'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'

const mocks = vi.hoisted(() => {
  return {
    confirm: vi.fn(async () => {
      return true
    }),
    tab: vi.fn(() => {
      return 'image'
    }),
    createUpload: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
  }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirm }
})

vi.mock('@/features/shared/use-workspace-tab', () => {
  return {
    currentWorkspaceTab: mocks.tab,
    setWorkspaceTab: vi.fn(),
  }
})

vi.mock('@/lib/api/images', () => {
  return { createImageOutputUpload: mocks.createUpload }
})

vi.mock('sonner', () => {
  return {
    toast: Object.assign(vi.fn(), { success: mocks.success, error: mocks.error }),
  }
})

const PRIMARY = 'primary-upload'
const MASK_REF = 'mask-ref-upload'
const REFERENCE = 'added-upload'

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

function maskDoc(): MaskDoc {
  return {
    schemaVersion: 2,
    primaryImageId: PRIMARY,
    primaryVersionId: null,
    areas: [
      {
        id: 'area-0',
        shape: 'brush',
        rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
        maskFile: 'mask-0',
        refId: MASK_REF,
        refVersionId: null,
        createdAt: new Date(0).toISOString(),
      },
    ],
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tab.mockReturnValue('image')
  mocks.confirm.mockResolvedValue(true)
  mocks.createUpload.mockResolvedValue(upload(REFERENCE))

  useImageGeneratorStore.setState({
    presetId: SEEDREAM_5_FLASH.id,
    references: [],
    uploadsById: { [PRIMARY]: upload(PRIMARY), [MASK_REF]: upload(MASK_REF) },
    maskPrimaryImageId: PRIMARY,
    maskSourceRecordId: null,
    maskDoc: maskDoc(),
    masks: ['data:image/png;base64,AA=='],
    maskSavedPrompt: 'saved prompt',
    prompt: 'Area 1 (center, x 10–30%, y 10–30%): blend it',
  })

  useGeneratorStore.setState({ presetId: SEEDREAM_5_FLASH.id, references: [], uploadsById: {} })
})

function currentMask() {
  const state = useImageGeneratorStore.getState()

  return {
    primaryImageId: state.maskPrimaryImageId,
    doc: state.maskDoc,
  }
}

describe('reference while a mask is set', () => {
  it('asks and replaces the mask with the reference', async () => {
    const isApplied = await applyImageOutputReference({ recordId: 'r1', outputId: 'o1' })
    const state = useImageGeneratorStore.getState()

    expect(isApplied).toBe(true)
    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(state.maskPrimaryImageId).toBeNull()
    expect(state.maskDoc).toBeNull()
    expect(state.references).toEqual([REFERENCE])
  })

  it('keeps the mask when the reference list is full', async () => {
    const max = imageReferenceMax(SEEDREAM_5_FLASH)
    const fullRefs = Array.from({ length: max }, (_, index) => {
      return `ref-${String(index)}`
    })

    useImageGeneratorStore.setState({
      references: fullRefs,
      uploadsById: {
        ...useImageGeneratorStore.getState().uploadsById,
        ...Object.fromEntries(
          fullRefs.map((id) => {
            return [id, upload(id)]
          }),
        ),
      },
    })

    const isApplied = await applyImageOutputReference({ recordId: 'r1', outputId: 'o1' })
    const state = useImageGeneratorStore.getState()

    expect(isApplied).toBe(false)
    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(state.maskPrimaryImageId).toBe(PRIMARY)
    expect(state.maskDoc).not.toBeNull()
    expect(state.references).toEqual(fullRefs)
    expect(mocks.error).toHaveBeenCalled()
  })

  it('keeps the mask when the confirm is cancelled', async () => {
    mocks.confirm.mockResolvedValue(false)

    const isApplied = await applyImageOutputReference({ recordId: 'r1', outputId: 'o1' })
    const state = useImageGeneratorStore.getState()

    expect(isApplied).toBe(false)
    expect(state.maskPrimaryImageId).toBe(PRIMARY)
    expect(state.maskDoc).not.toBeNull()
    expect(state.references).toEqual([])
  })

  it('restores the mask from the undo action', async () => {
    await applyImageOutputReference({ recordId: 'r1', outputId: 'o1' })

    const options = mocks.success.mock.calls.at(0)?.[1] as
      | { action: { onClick: () => void } }
      | undefined

    expect(options).toBeDefined()
    options?.action.onClick()

    const restored = currentMask()

    expect(restored.primaryImageId).toBe(PRIMARY)
    expect(restored.doc?.areas[0]?.refId).toBe(MASK_REF)
    expect(useImageGeneratorStore.getState().references).toEqual([])
  })

  it('changes nothing on the video tab', async () => {
    mocks.tab.mockReturnValue('video')

    await applyImageOutputReference({ recordId: 'r1', outputId: 'o1' })
    const state = useImageGeneratorStore.getState()

    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(state.maskPrimaryImageId).toBe(PRIMARY)
    expect(state.maskDoc).not.toBeNull()
  })
})
