// @vitest-environment jsdom
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'
import { reuseImagePrompt } from '@/features/history/actions/image-actions'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { resetReuseSwaps } from '@/features/shared/reuse-swap'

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

vi.mock('@/features/image-generator/media-actions', () => {
  return { applyImageOutputReference: vi.fn() }
})

vi.mock('sonner', () => {
  return {
    toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }),
  }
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

  it('closes the viewer after applying so the prompt bar is reachable', async () => {
    mocks.fetchUploadsByIds.mockResolvedValue([])

    const base = required(imageItemsOf(['reuse-output'])[0], 'image item')

    useHistoryViewerStore.getState().open('reuse-output')
    await reuseImagePrompt(base)

    expect(useHistoryViewerStore.getState().selectedId).toBeNull()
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

describe('reuseImagePrompt normalization notes', () => {
  it('shows normalization notes for a removed record option and trims references', async () => {
    const references = Array.from({ length: 16 }, (_, index) => {
      return upload(`reuse-ref-${index}`, 'image')
    })

    mocks.fetchUploadsByIds.mockResolvedValue(references)

    const base = required(imageItemsOf(['reuse-old'])[0], 'image item')

    const source = {
      ...base.source,
      input: {
        ...base.source.input,
        presetId: 'gemini-nano-banana-2.1',
        aspectRatio: 'auto',
        resolution: '512',
        quality: 'high' as const,
        background: 'transparent' as const,
        references: references.map((item) => {
          return item.id
        }),
        seed: null,
      },
    }

    await reuseImagePrompt({ ...base, source })

    const state = useImageGeneratorStore.getState()

    expect(state.quality).toBeNull()
    expect(state.background).toBeNull()
    expect(state.references).toHaveLength(14)

    const message = String(vi.mocked(toast.info).mock.calls.at(-1)?.[0] ?? '')

    expect(message).toContain('Quality removed')
    expect(message).toContain('Background removed')
    expect(message).toContain('Removed 2 image references')
  })
})

describe('reuseImagePrompt with two requests', () => {
  it('keeps the newer one when the older loads last', async () => {
    const slow = Promise.withResolvers<UploadItem[]>()
    const first = upload('slow-ref', 'image')
    const second = upload('fast-ref', 'image')

    mocks.fetchUploadsByIds.mockReturnValueOnce(slow.promise).mockResolvedValueOnce([second])

    const base = required(imageItemsOf(['reuse-output'])[0], 'image item')

    const sourceFor = (prompt: string, reference: string) => {
      return {
        ...base.source,
        input: { ...base.source.input, prompt, references: [reference] },
      }
    }

    const older = reuseImagePrompt({ ...base, source: sourceFor('older', first.id) })

    await reuseImagePrompt({ ...base, source: sourceFor('newer', second.id) })
    slow.resolve([first])
    await older

    const state = useImageGeneratorStore.getState()

    expect(state.prompt).toBe('newer')
    expect(state.references).toEqual([second.id])
  })
})
