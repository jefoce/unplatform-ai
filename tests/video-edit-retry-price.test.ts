import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '@/lib/fetcher'

import { storedRecord } from './helpers/stored-record'

interface ConfirmParams {
  description: string
  onConfirm: () => Promise<void>
}

const mocks = vi.hoisted(() => {
  return {
    confirm: vi.fn(),
    estimate: vi.fn(),
    retry: vi.fn(),
    byIds: vi.fn(),
    download: vi.fn(),
    toastError: vi.fn(),
  }
})

vi.mock('@/features/history/actions/confirm-regenerate', () => {
  return { confirmRegenerateAction: mocks.confirm }
})

vi.mock('@/features/history/actions/record-actions', () => {
  return { retryDownload: mocks.download }
})

vi.mock('@/lib/api/credits', () => {
  return { refreshCredits: vi.fn() }
})

vi.mock('@/lib/history-feed-refresh', () => {
  return { refreshHistoryFeeds: vi.fn() }
})

vi.mock('@/lib/notify', () => {
  return { toastError: mocks.toastError }
})

vi.mock('sonner', () => {
  return { toast: vi.fn() }
})

vi.mock('@/lib/api/generations', () => {
  return {
    deleteGeneration: vi.fn(),
    fetchEstimate: mocks.estimate,
    fetchGenerationsByIds: mocks.byIds,
    retryEditRequest: mocks.retry,
  }
})

const { handleRetryEditRun } = await import('@/features/history/edit-runs/edit-run-actions')

const FAILED = storedRecord('run', {
  status: 'failed',
  error: 'The model refused',
  attachedTo: { recordId: 'source', versionId: 'source' },
})

beforeEach(() => {
  vi.clearAllMocks()
  mocks.byIds.mockResolvedValue({ items: [FAILED] })
  mocks.estimate.mockResolvedValue({ estimatedUsd: 0.15 })
  mocks.retry.mockResolvedValue(FAILED)

  mocks.confirm.mockImplementation((params: ConfirmParams) => {
    return params.onConfirm()
  })
})

describe('price of a retry', () => {
  it('sends the price the user saw', async () => {
    handleRetryEditRun('run')

    await vi.waitFor(() => {
      expect(mocks.retry).toHaveBeenCalledWith('run', { expectedUsd: 0.15 })
    })

    expect(mocks.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ description: 'Run this edit again for $0.15?' }),
    )
  })

  it.each([
    [
      'is unknown',
      () => {
        return mocks.estimate.mockResolvedValue({ estimatedUsd: null })
      },
    ],
    [
      'cannot be read',
      () => {
        return mocks.estimate.mockRejectedValue(new Error('Offline'))
      },
    ],
  ])('offers nothing to pay while the price %s', async (_name, arrange) => {
    arrange()
    handleRetryEditRun('run')

    await vi.waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalled()
    })

    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(mocks.retry).not.toHaveBeenCalled()
  })

  it('asks again when the price changed', async () => {
    mocks.estimate
      .mockResolvedValueOnce({ estimatedUsd: 0.15 })
      .mockResolvedValueOnce({ estimatedUsd: 0.3 })

    mocks.retry.mockRejectedValueOnce(new ApiError({ status: 412, message: 'The price changed' }))
    handleRetryEditRun('run')

    await vi.waitFor(() => {
      expect(mocks.retry).toHaveBeenLastCalledWith('run', { expectedUsd: 0.3 })
    })

    expect(mocks.confirm).toHaveBeenLastCalledWith(
      expect.objectContaining({ description: 'Run this edit again for $0.30?' }),
    )
  })

  it('fetches a paid result again without asking for a price', async () => {
    mocks.byIds.mockResolvedValue({
      items: [{ ...FAILED, error: 'Download failed: 500', downloadFailed: true }],
    })

    mocks.estimate.mockRejectedValue(new Error('Offline'))
    handleRetryEditRun('run')

    await vi.waitFor(() => {
      expect(mocks.download).toHaveBeenCalledWith('run')
    })

    expect(mocks.retry).not.toHaveBeenCalled()
  })
})
