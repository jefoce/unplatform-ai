// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { HISTORY_POLL_MS } from '@/core/constants'
import type { AttachedTo } from '@/core/schemas/image-record'
import { type MaskRun, useMaskRunStore } from '@/features/image-generator/mask-runs'
import { useMaskRunWatch } from '@/features/image-generator/use-mask-run-watch'
import { ApiError } from '@/lib/fetcher'

import { imageRecord } from './helpers/image-record'

const mocks = vi.hoisted(() => {
  return {
    getEditStack: vi.fn(),
    getImage: vi.fn(),
    refreshImages: vi.fn(async () => {}),
    refreshCredits: vi.fn(async () => {}),
    toastError: vi.fn(),
    toastSuccess: vi.fn(),
    mutate: vi.fn(async () => {}),
  }
})

vi.mock('@/lib/api/edits', () => {
  return { getEditStack: mocks.getEditStack }
})

vi.mock('swr', () => {
  return { mutate: mocks.mutate }
})

vi.mock('@/lib/api/images', () => {
  return { getImage: mocks.getImage }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return { refreshImages: mocks.refreshImages }
})

vi.mock('@/lib/api/credits', () => {
  return { refreshCredits: mocks.refreshCredits }
})

vi.mock('sonner', () => {
  return { toast: { success: mocks.toastSuccess, error: mocks.toastError } }
})

const ATTACHED: AttachedTo = { recordId: 'source-record', versionId: 'base-version' }
const DELETED_ID = '11111111-1111-4111-8111-111111111111'
const FINISHED_ID = '22222222-2222-4222-8222-222222222222'

function runOf(id: string): MaskRun {
  return {
    id,
    attachedTo: ATTACHED,
    input: imageRecord().input,
    provider: 'openrouter',
    estimatedUsd: 0.02,
    isFailed: false,
    error: null,
    graceNotBefore: null,
  }
}

beforeEach(() => {
  useMaskRunStore.setState({ runs: [] })
  mocks.getEditStack.mockReset()
  mocks.getEditStack.mockResolvedValue(null)
  mocks.getImage.mockReset()
  mocks.refreshImages.mockClear()
  mocks.toastSuccess.mockClear()
})

afterEach(cleanup)

describe('mask run watch', () => {
  it('keeps polling the other runs after a deleted run answers 404', async () => {
    useMaskRunStore.getState().add(runOf(DELETED_ID))
    useMaskRunStore.getState().add(runOf(FINISHED_ID))

    mocks.getImage.mockImplementation((id: string) => {
      if (id === DELETED_ID) {
        return Promise.reject(new ApiError({ status: 404, message: 'Image not found' }))
      }

      return Promise.resolve(imageRecord({ id: FINISHED_ID, status: 'completed' }))
    })

    renderHook(() => {
      useMaskRunWatch()
    })

    await vi.waitFor(() => {
      expect(useMaskRunStore.getState().runs).toEqual([])
    })

    expect(mocks.refreshImages).toHaveBeenCalled()
  })

  it('keeps a failed run on its source card instead of dropping it', async () => {
    useMaskRunStore.getState().add(runOf(FINISHED_ID))

    mocks.getImage.mockResolvedValue(
      imageRecord({ id: FINISHED_ID, status: 'failed', error: 'Provider rejected the mask' }),
    )

    renderHook(() => {
      useMaskRunWatch()
    })

    await vi.waitFor(() => {
      expect(useMaskRunStore.getState().runs[0]?.isFailed).toBe(true)
    })

    expect(useMaskRunStore.getState().runs[0]?.error).toBe('Provider rejected the mask')
    expect(mocks.refreshImages).toHaveBeenCalled()
  })

  it('stops polling once the finished run leaves the store', async () => {
    vi.useFakeTimers()
    useMaskRunStore.getState().add(runOf(FINISHED_ID))

    mocks.getImage.mockResolvedValue(imageRecord({ id: FINISHED_ID, status: 'completed' }))

    renderHook(() => {
      useMaskRunWatch()
    })

    await vi.advanceTimersByTimeAsync(0)

    expect(useMaskRunStore.getState().runs).toEqual([])

    const calls = mocks.getImage.mock.calls.length

    await vi.advanceTimersByTimeAsync(HISTORY_POLL_MS * 2)

    expect(mocks.getImage.mock.calls.length).toBe(calls)
    vi.useRealTimers()
  })
})

describe('mask run watch failed target version', () => {
  it('fails the run and does not announce the edit as ready', async () => {
    useMaskRunStore.getState().add(runOf(FINISHED_ID))

    mocks.getImage.mockResolvedValue(imageRecord({ id: FINISHED_ID, status: 'completed' }))

    mocks.getEditStack.mockResolvedValue({
      recordId: ATTACHED.recordId,
      coverId: ATTACHED.versionId,
      versions: [
        {
          id: 'failed-version',
          parentId: ATTACHED.versionId,
          toolId: 'mask',
          file: 'edits/source-record/failed-version.png',
          width: 8,
          height: 8,
          hasAlpha: false,
          generationId: FINISHED_ID,
          label: 'Mask edit',
          createdAt: '2026-01-01T00:00:00.000Z',
          status: 'failed',
          error: 'The model changed the framing, so the edit could not be placed.',
        },
      ],
    })

    renderHook(() => {
      useMaskRunWatch()
    })

    await vi.waitFor(() => {
      expect(useMaskRunStore.getState().runs[0]?.isFailed).toBe(true)
    })

    expect(useMaskRunStore.getState().runs[0]?.error).toBe(
      'The model changed the framing, so the edit could not be placed.',
    )

    expect(useMaskRunStore.getState().runs).toHaveLength(1)
    expect(toast.success).not.toHaveBeenCalled()
    expect(mocks.refreshImages).toHaveBeenCalled()
  })
})
