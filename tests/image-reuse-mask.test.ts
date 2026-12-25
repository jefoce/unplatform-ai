// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import { reuseImagePrompt } from '@/features/history/actions/image-actions'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { resetReuseSwaps } from '@/features/shared/reuse-swap'
import type { ImageGridItem } from '@/lib/feed/history-item'

import { imageItemsOf } from './helpers/image-history'
import { required } from './helpers/required'
import { upload } from './helpers/validation-fixtures'

const mocks = vi.hoisted(() => {
  return {
    fetchUploadsByIds: vi.fn(),
    setWorkspaceTab: vi.fn(),
    confirmAction: vi.fn(),
  }
})

vi.mock('@/lib/api/generations', () => {
  return { fetchUploadsByIds: mocks.fetchUploadsByIds }
})

vi.mock('@/features/shared/use-workspace-tab', () => {
  return { setWorkspaceTab: mocks.setWorkspaceTab }
})

vi.mock('@/features/image-generator/media-actions', () => {
  return { applyImageOutputReference: vi.fn() }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirmAction }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }
})

function maskDocOf(primaryId: string, refId: string): MaskDoc {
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

function withoutMaskSource(base: ImageGridItem) {
  return {
    ...base.source,
    input: {
      ...base.source.input,
      references: [],
      maskPrimaryImageId: null,
      maskDoc: null,
      maskSourceRecordId: null,
    },
  }
}

beforeEach(() => {
  mocks.fetchUploadsByIds.mockReset()
  mocks.setWorkspaceTab.mockReset()
  mocks.confirmAction.mockReset()
  mocks.confirmAction.mockResolvedValue(true)
  resetReuseSwaps()

  useImageGeneratorStore.setState({
    presetId: 'gemini-3.1-flash-image',
    prompt: '',
    references: ['stale-reference'],
    uploadsById: {},
    seed: null,
    maskPrimaryImageId: null,
    maskDoc: null,
    maskSavedPrompt: null,
  })
})

describe('reuseImagePrompt with a mask', () => {
  it('restores mask mode with the saved layers and refs', async () => {
    const primary = upload('mask-primary', 'image')
    const ref = upload('mask-ref', 'image')

    mocks.fetchUploadsByIds.mockResolvedValue([primary, ref])

    const base = required(imageItemsOf(['reuse-output'])[0], 'image item')

    const source = {
      ...base.source,
      input: {
        ...base.source.input,
        references: [],
        maskPrimaryImageId: primary.id,
        maskRefIds: [ref.id],
        maskSourceRecordId: 'card-1',
        maskDoc: maskDocOf(primary.id, ref.id),
      },
    }

    await reuseImagePrompt({ ...base, source })

    const state = useImageGeneratorStore.getState()

    expect(state.maskPrimaryImageId).toBe(primary.id)
    expect(state.maskSourceRecordId).toBe('card-1')
    expect(state.maskDoc?.areas).toHaveLength(1)
    expect(state.references).toEqual([])
    expect(state.uploadsById[ref.id]).toEqual(ref)
    expect(mocks.confirmAction).not.toHaveBeenCalled()
  })

  it('clears a stale mask when the reused record has none', async () => {
    const oldPrimary = upload('old-mask-primary', 'image')
    const oldRef = upload('old-mask-ref', 'image')

    useImageGeneratorStore.setState({
      prompt: 'old mask prompt',
      maskPrimaryImageId: oldPrimary.id,
      maskDoc: maskDocOf(oldPrimary.id, oldRef.id),
      maskSavedPrompt: 'old mask prompt',
    })

    mocks.fetchUploadsByIds.mockResolvedValue([])

    const base = required(imageItemsOf(['reuse-output'])[0], 'image item')

    const source = withoutMaskSource(base)

    await reuseImagePrompt({ ...base, source })

    const state = useImageGeneratorStore.getState()

    expect(mocks.confirmAction).toHaveBeenCalledTimes(1)

    expect(mocks.confirmAction).toHaveBeenCalledWith({
      title: 'Replace your mask edit?',
      message: 'Reuse replaces the prompt bar, including the mask and its areas.',
      confirmLabel: 'Replace',
      cancelLabel: 'Keep editing',
      tone: 'danger',
    })

    expect(state.maskPrimaryImageId).toBeNull()
    expect(state.maskDoc).toBeNull()
    expect(state.prompt).toBe('a cat')
  })

  it('keeps the mask when the replace is cancelled', async () => {
    const oldPrimary = upload('old-mask-primary', 'image')
    const oldRef = upload('old-mask-ref', 'image')

    useImageGeneratorStore.setState({
      prompt: 'old mask prompt',
      maskPrimaryImageId: oldPrimary.id,
      maskDoc: maskDocOf(oldPrimary.id, oldRef.id),
      maskSavedPrompt: 'old mask prompt',
    })

    mocks.confirmAction.mockResolvedValue(false)

    const base = required(imageItemsOf(['reuse-output'])[0], 'image item')

    const source = withoutMaskSource(base)

    await reuseImagePrompt({ ...base, source })

    const state = useImageGeneratorStore.getState()

    expect(mocks.confirmAction).toHaveBeenCalledTimes(1)
    expect(state.maskPrimaryImageId).toBe(oldPrimary.id)
    expect(state.prompt).toBe('old mask prompt')
  })
})
