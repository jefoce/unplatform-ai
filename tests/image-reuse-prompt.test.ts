// @vitest-environment jsdom
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { reuseImagePrompt } from '@/features/history/actions/image-actions'
import { resetReuseSwaps } from '@/features/history/actions/reuse-swap'
import { useImageGeneratorStore } from '@/features/image-generator/store'

import { imageItemsOf } from './helpers/image-history'
import { required } from './helpers/required'
import { upload } from './helpers/validation-fixtures'

const mocks = vi.hoisted(() => {
  return {
    fetchUploadsByIds: vi.fn(),
    setWorkspaceTab: vi.fn(),
  }
})

vi.mock('@/lib/api/generations', () => {
  return { fetchUploadsByIds: mocks.fetchUploadsByIds }
})

vi.mock('@/features/shared/use-workspace-tab', () => {
  return { setWorkspaceTab: mocks.setWorkspaceTab }
})

vi.mock('@/features/generator/media-actions', () => {
  return { applyImageOutputReference: vi.fn() }
})

vi.mock('sonner', () => {
  return { toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }
})

beforeEach(() => {
  mocks.fetchUploadsByIds.mockReset()
  mocks.setWorkspaceTab.mockReset()
  resetReuseSwaps()

  useImageGeneratorStore.setState({
    presetId: 'gemini-3.1-flash-image',
    prompt: '',
    references: ['stale-reference'],
    uploadsById: {},
    seed: null,
  })
})

describe('reuseImagePrompt', () => {
  it('loads the references and the seed into the draft', async () => {
    const first = upload('reuse-ref-1', 'image')
    const second = upload('reuse-ref-2', 'image')

    mocks.fetchUploadsByIds.mockResolvedValue([first, second])

    const base = required(imageItemsOf(['reuse-output'])[0], 'image item')

    const source = {
      ...base.source,
      input: {
        ...base.source.input,
        references: [first.id, second.id],
        seed: 42,
      },
      seedUsed: 42,
      seedLocked: true,
    }

    await reuseImagePrompt({ ...base, source })

    const state = useImageGeneratorStore.getState()

    expect(state.references).toEqual([first.id, second.id])
    expect(state.references).not.toContain('stale-reference')
    expect(state.seed).toBe(42)
    expect(state.prompt).toBe('a cat')
    expect(mocks.setWorkspaceTab).toHaveBeenCalledWith('image')
  })

  it('restores mask mode with the saved layers and refs', async () => {
    const primary = upload('mask-primary', 'image')
    const ref = upload('mask-ref', 'image')

    mocks.fetchUploadsByIds.mockResolvedValue([primary, ref])

    const base = required(imageItemsOf(['reuse-output'])[0], 'image item')
    const createdAt = new Date(0).toISOString()

    const maskDoc = {
      schemaVersion: 2 as const,
      primaryImageId: primary.id,
      primaryVersionId: null,
      areas: [
        {
          id: 'file-a',
          shape: 'brush' as const,
          rect: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 },
          maskFile: 'file-a',
          refId: ref.id,
          refVersionId: null,
          createdAt,
        },
      ],
    }

    const source = {
      ...base.source,
      input: {
        ...base.source.input,
        references: [],
        maskPrimaryImageId: primary.id,
        maskRefIds: [ref.id],
        maskSourceRecordId: 'card-1',
        maskDoc,
      },
    }

    await reuseImagePrompt({ ...base, source })

    const state = useImageGeneratorStore.getState()

    expect(state.maskPrimaryImageId).toBe(primary.id)
    expect(state.maskSourceRecordId).toBe('card-1')
    expect(state.maskDoc?.areas).toHaveLength(1)
    expect(state.references).toEqual([])
    expect(state.uploadsById[ref.id]).toEqual(ref)
  })

  it('moves a deprecated record to its successor with one notice', async () => {
    mocks.fetchUploadsByIds.mockResolvedValue([])

    const base = required(imageItemsOf(['reuse-old'])[0], 'image item')

    const source = {
      ...base.source,
      input: {
        ...base.source.input,
        presetId: 'gpt-image-2.5-flare',
        resolution: null,
        quality: 'xhigh' as const,
        background: 'transparent' as const,
      },
      seedUsed: null,
      seedLocked: false,
    }

    await reuseImagePrompt({ ...base, source })

    const state = useImageGeneratorStore.getState()

    expect(state.presetId).toBe('gpt-image-2.6-flare')
    expect(state.quality).toBe('xhigh')
    expect(state.background).toBe('transparent')

    expect(vi.mocked(toast.info)).toHaveBeenCalledWith(
      'Switched to GPT Image 2.6 Flare, the newer version at the same price.',
      expect.objectContaining({
        action: expect.objectContaining({ label: 'Undo' }),
      }),
    )
  })
})
