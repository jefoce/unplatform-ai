// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { MaskDoc } from '@/core/mask/areas'
import { reuseImagePrompt } from '@/features/history/actions/image-actions'
import { imageInputFromState } from '@/features/image-generator/image-submit-input'
import { restoreMaskDraft } from '@/features/image-generator/mask-draft'
import { startMaskPrompt } from '@/features/image-generator/mask-prompt'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { resetReuseSwaps } from '@/features/shared/reuse-swap'

import { SEEDREAM_5_FLASH } from '../src/core/presets/image/seedream/seedream-5-0-flash'
import { imageItemsOf } from './helpers/image-history'
import { required } from './helpers/required'
import { upload } from './helpers/validation-fixtures'

const mocks = vi.hoisted(() => {
  return {
    loadMaskFiles: vi.fn(),
    fetchUploadsByIds: vi.fn(),
    setWorkspaceTab: vi.fn(),
  }
})

vi.mock('@/lib/api/masks', () => {
  return { loadMaskFiles: mocks.loadMaskFiles, deleteMaskFiles: vi.fn() }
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

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }
})

const PNG = 'data:image/png;base64,AAAA'

function docWithRef(primaryId: string, refId: string): MaskDoc {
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

function docWithTwoRefs(primaryId: string, firstRefId: string, secondRefId: string): MaskDoc {
  const doc = docWithRef(primaryId, firstRefId)

  return {
    ...doc,
    areas: [
      ...doc.areas,
      {
        id: 'file-b',
        shape: 'brush',
        rect: { x: 0.5, y: 0.5, w: 0.2, h: 0.2 },
        maskFile: 'file-b',
        refId: secondRefId,
        refVersionId: null,
        createdAt: new Date(0).toISOString(),
      },
    ],
  }
}

beforeEach(() => {
  resetReuseSwaps()
  mocks.loadMaskFiles.mockReset()
  mocks.fetchUploadsByIds.mockReset()
  mocks.setWorkspaceTab.mockReset()
  mocks.loadMaskFiles.mockResolvedValue([PNG])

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

describe('reuse a masked generation', () => {
  it('stores the mask doc in the submit body and restores it with the area prompt', async () => {
    const primary = upload('mask-primary', 'image')
    const ref = upload('mask-ref', 'image')
    const uploads = { [primary.id]: primary, [ref.id]: ref }
    const doc = docWithRef(primary.id, ref.id)

    mocks.fetchUploadsByIds.mockResolvedValue([primary, ref])

    const storedPrompt = startMaskPrompt({
      preset: SEEDREAM_5_FLASH,
      doc,
      uploads,
      userText: `a cat\nArea 1 (upper left): keep the face`,
    })

    const body = imageInputFromState({
      ...useImageGeneratorStore.getState(),
      prompt: storedPrompt,
      maskPrimaryImageId: primary.id,
      maskDoc: doc,
      masks: [PNG],
    })

    expect(body.maskDoc).toEqual(doc)
    expect(body.maskRefIds).toEqual([ref.id])
    expect(body.maskMode?.regions).toHaveLength(1)

    const base = required(imageItemsOf(['reuse-output'])[0], 'image item')
    const source = { ...base.source, input: { ...base.source.input, ...body } }

    await reuseImagePrompt({ ...base, source })
    await restoreMaskDraft()

    const state = useImageGeneratorStore.getState()

    expect(
      state.maskDoc?.areas.map((entry) => {
        return entry.refId
      }),
    ).toEqual([ref.id])

    expect(state.masks).toEqual([PNG])
    expect(state.prompt).toContain('keep the face')
  })

  it('drops a missing mask ref and renumbers the remaining tokens on reuse', async () => {
    const primary = upload('mask-primary', 'image')
    const missing = upload('mask-missing', 'image')
    const kept = upload('mask-kept', 'image')
    const doc = docWithTwoRefs(primary.id, missing.id, kept.id)
    const uploads = { [primary.id]: primary, [missing.id]: missing, [kept.id]: kept }

    const storedPrompt = startMaskPrompt({
      preset: SEEDREAM_5_FLASH,
      doc,
      uploads,
      userText: 'a cat',
    })

    const body = imageInputFromState({
      ...useImageGeneratorStore.getState(),
      prompt: storedPrompt,
      maskPrimaryImageId: primary.id,
      maskDoc: doc,
      masks: [PNG],
    })

    mocks.fetchUploadsByIds.mockResolvedValue([primary, kept])

    const base = required(imageItemsOf(['reuse-output'])[0], 'image item')
    const source = { ...base.source, input: { ...base.source.input, ...body } }

    await reuseImagePrompt({ ...base, source })

    const state = useImageGeneratorStore.getState()

    expect(
      state.maskDoc?.areas.map((entry) => {
        return entry.refId
      }),
    ).toEqual([null, kept.id])

    expect(state.prompt).not.toContain('image 4')
    expect(state.prompt).toContain('blend in image 3 naturally')
  })
})
