// @vitest-environment jsdom
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import type { ImageRecord } from '@/core/schemas/image-record'
import { editMaskVersion } from '@/features/history/actions/edit-mask-version'
import { reuseImagePrompt } from '@/features/history/actions/image-actions'
import { useMaskAvailabilityStore } from '@/features/image-generator/mask-availability'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { resetReuseSwaps } from '@/features/shared/reuse-swap'
import type * as ImagesApi from '@/lib/api/images'

import { GEMINI_NANO_BANANA_21 } from '../src/core/presets/image/gemini/gemini-nano-banana-2.1'
import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'
import { imageItemsOf } from './helpers/image-history'
import { required } from './helpers/required'
import { upload } from './helpers/validation-fixtures'

const mocks = vi.hoisted(() => {
  return {
    loadMaskFiles: vi.fn(),
    fetchUploadsByIds: vi.fn(),
    setWorkspaceTab: vi.fn(),
    confirmAction: vi.fn(),
    getImage: vi.fn(),
  }
})

vi.mock('@/lib/api/masks', () => {
  return { loadMaskFiles: mocks.loadMaskFiles, deleteMaskFiles: vi.fn() }
})

vi.mock('@/lib/api/generations', () => {
  return { fetchUploadsByIds: mocks.fetchUploadsByIds }
})

vi.mock('@/lib/api/images', async (importOriginal) => {
  const original = await importOriginal<typeof ImagesApi>()

  return { ...original, getImage: mocks.getImage }
})

vi.mock('@/features/shared/use-workspace-tab', () => {
  return { setWorkspaceTab: mocks.setWorkspaceTab }
})

vi.mock('@/features/generator/media-actions', () => {
  return { applyImageOutputReference: vi.fn() }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirmAction }
})

vi.mock('sonner', () => {
  return {
    toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }),
  }
})

const PNG = 'data:image/png;base64,AAAA'

function maskDoc(primaryId: string, refId: string): MaskDoc {
  return {
    schemaVersion: 2,
    primaryImageId: primaryId,
    primaryVersionId: null,
    areas: [
      {
        id: 'file-a',
        shape: 'brush',
        rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
        maskFile: 'file-a',
        refId,
        refVersionId: null,
        createdAt: new Date(0).toISOString(),
      },
    ],
  }
}

function generationRecord(primaryId: string, refId: string): ImageRecord {
  return {
    id: 'generation-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    status: 'completed',
    provider: 'openrouter',
    preset: { id: SEEDREAM_5_FLASH.id, title: SEEDREAM_5_FLASH.title, slug: 'seedream' },
    attachedTo: { recordId: 'source-record', versionId: 'parent-version' },
    input: {
      presetId: SEEDREAM_5_FLASH.id,
      prompt: 'mask prompt',
      count: 1,
      aspectRatio: '16:9',
      resolution: '1K',
      quality: null,
      background: null,
      references: [],
      seed: null,
      maskSourceRecordId: 'source-record',
      maskPrimaryImageId: primaryId,
      maskDoc: maskDoc(primaryId, refId),
      masks: [PNG],
    },
    outputs: [],
    seedUsed: null,
    cost: {
      pricingVersion: 0,
      currency: 'USD',
      unit: 'image',
      estimatedUsd: 0.04,
      actualUsd: 0.04,
      priceSource: 'mock',
      billed: true,
    },
  }
}

beforeEach(() => {
  resetReuseSwaps()
  mocks.loadMaskFiles.mockReset()
  mocks.fetchUploadsByIds.mockReset()
  mocks.setWorkspaceTab.mockReset()
  mocks.confirmAction.mockReset()
  mocks.confirmAction.mockResolvedValue(true)
  mocks.getImage.mockReset()
  mocks.loadMaskFiles.mockResolvedValue([PNG])
  useMaskAvailabilityStore.setState({ isLoaded: false, ready: [] })

  useImageGeneratorStore.setState({
    presetId: SEEDREAM_5_FLASH.id,
    prompt: '',
    references: [],
    uploadsById: {},
    seed: null,
    maskPrimaryImageId: null,
    maskSourceRecordId: null,
    maskDoc: null,
    masks: [],
    maskSavedPrompt: null,
  })
})

describe('edit a mask version', () => {
  it('reopens mask mode on the source record at its parent version', async () => {
    const primary = upload('mask-primary', 'image')
    const ref = upload('mask-ref', 'image')
    const record = generationRecord(primary.id, ref.id)

    mocks.fetchUploadsByIds.mockResolvedValue([primary, ref])
    mocks.getImage.mockResolvedValue(record)

    await editMaskVersion({ generationId: record.id, parentVersionId: 'parent-version' })

    const state = useImageGeneratorStore.getState()

    expect(state.maskSourceRecordId).toBe('source-record')
    expect(state.maskPrimaryImageId).toBe(primary.id)
    expect(state.maskDoc?.primaryVersionId).toBe('parent-version')

    expect(
      state.maskDoc?.areas.map((area) => {
        return area.refId
      }),
    ).toEqual([ref.id])

    expect(state.prompt).toBe('mask prompt')
    expect(mocks.setWorkspaceTab).toHaveBeenCalledWith('image')
  })

  it('switches to an available bar model when the generation model is unavailable', async () => {
    const primary = upload('mask-primary', 'image')
    const ref = upload('mask-ref', 'image')
    const record = generationRecord(primary.id, ref.id)

    useMaskAvailabilityStore.setState({ isLoaded: true, ready: [GEMINI_NANO_BANANA_21] })
    useImageGeneratorStore.setState({ presetId: GEMINI_NANO_BANANA_21.id })
    mocks.fetchUploadsByIds.mockResolvedValue([primary, ref])
    mocks.getImage.mockResolvedValue(record)

    await editMaskVersion({ generationId: record.id, parentVersionId: 'parent-version' })

    expect(useImageGeneratorStore.getState().presetId).toBe(GEMINI_NANO_BANANA_21.id)
    expect(toast.info).toHaveBeenCalled()
  })

  it('stays out of mask mode when no available model can take a mask', async () => {
    const primary = upload('mask-primary', 'image')
    const ref = upload('mask-ref', 'image')
    const record = generationRecord(primary.id, ref.id)

    useMaskAvailabilityStore.setState({ isLoaded: true, ready: [] })
    useImageGeneratorStore.setState({ presetId: GEMINI_NANO_BANANA_21.id })
    mocks.getImage.mockResolvedValue(record)

    await editMaskVersion({ generationId: record.id, parentVersionId: 'parent-version' })

    expect(useImageGeneratorStore.getState().maskPrimaryImageId).toBeNull()
    expect(toast.error).toHaveBeenCalled()
  })
})

describe('reuse a record with a mask version selected', () => {
  it('loads the record like any other reuse and leaves no mask state', async () => {
    const oldPrimary = upload('old-mask-primary', 'image')
    const oldRef = upload('old-mask-ref', 'image')

    useImageGeneratorStore.setState({
      prompt: 'old mask prompt',
      maskPrimaryImageId: oldPrimary.id,
      maskDoc: maskDoc(oldPrimary.id, oldRef.id),
      maskSavedPrompt: 'old mask prompt',
    })

    mocks.fetchUploadsByIds.mockResolvedValue([])

    const base = required(imageItemsOf(['reuse-output'])[0], 'image item')

    const source = {
      ...base.source,
      input: {
        ...base.source.input,
        references: [],
        maskPrimaryImageId: null,
        maskDoc: null,
        maskSourceRecordId: null,
      },
    }

    await reuseImagePrompt({ ...base, source })

    const state = useImageGeneratorStore.getState()

    expect(mocks.getImage).not.toHaveBeenCalled()
    expect(state.maskPrimaryImageId).toBeNull()
    expect(state.maskDoc).toBeNull()
    expect(state.prompt).toBe('a cat')
  })
})
