// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { runEntries, runMeta, startToolRun, useToolRunStore } from '@/features/tools/tool-run'
import { activeToolRunsFor } from '@/features/tools/tool-run-status'
import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'
import { useUpscaleRun } from '@/features/tools/use-upscale-run'
import { cancelTool, createTool, getTool } from '@/lib/api/tools'

import { required } from './helpers/required'

vi.mock('@/lib/api/tools', () => {
  return { cancelTool: vi.fn(), createTool: vi.fn(), getTool: vi.fn() }
})

vi.mock('@/lib/history-feed-refresh', () => {
  return { refreshHistoryFeeds: vi.fn(async () => {}) }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return { refreshImages: vi.fn(async () => {}) }
})

vi.mock('@/lib/api/edits', () => {
  return {
    getEditStack: vi.fn(async () => {
      return null
    }),
  }
})

vi.mock('swr', () => {
  const mutate = vi.fn(async () => {})

  return {
    mutate,
    useSWRConfig: () => {
      return { mutate }
    },
  }
})

function downloadStub(): ToolModelDownload {
  return {
    isDialogOpen: false,
    isDownloading: false,
    models: [],
    check: vi.fn(),
    openFor: vi.fn(),
    close: vi.fn(),
    confirm: vi.fn(),
    cancel: vi.fn(),
    retry: vi.fn(),
  }
}

function toolRecord(status: ToolRecord['status'], progress: number): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: 'tool-one',
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: 'record-one', outputId: 'output-one' },
    fromVersionId: null,
    inputs: { scale: 2, modelId: 'realesrgan' },
    outputs: [],
    status,
    progress,
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
  }
}

function body(): ToolCreateBody {
  return {
    role: 'upscale',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: 'record-one', outputId: 'output-one' },
    fromVersionId: null,
    inputs: { scale: 2, modelId: 'realesrgan' },
  }
}

beforeEach(() => {
  runEntries.clear()
  runMeta.clear()
  useToolRunStore.setState({ version: 0 })
  vi.mocked(cancelTool).mockReset()
  vi.mocked(createTool).mockReset()
  vi.mocked(getTool).mockReset()
})

afterEach(() => {
  cleanup()
})

describe('useUpscaleRun run state', () => {
  it('reads an active upscale run from the shared store', async () => {
    vi.mocked(createTool).mockResolvedValue(toolRecord('running', 42))
    vi.mocked(getTool).mockResolvedValue(toolRecord('running', 42))

    await startToolRun(body())

    const { result } = renderHook(() => {
      return useUpscaleRun(downloadStub())
    })

    expect(result.current.isRunning).toBe(true)
    expect(result.current.progress).toBe(42)
  })

  it('follows a shared store update while the run is active', async () => {
    vi.mocked(createTool).mockResolvedValue(toolRecord('running', 10))
    vi.mocked(getTool).mockReturnValue(new Promise(() => {}))

    await startToolRun(body())

    const { result } = renderHook(() => {
      return useUpscaleRun(downloadStub())
    })

    const id = required([...runEntries.keys()][0], 'run id')

    act(() => {
      useToolRunStore.getState().update(id, {
        record: toolRecord('running', 73),
        error: null,
        isDone: false,
      })
    })

    expect(result.current.progress).toBe(73)
  })

  it('dismisses a cancelled run after the outcome', async () => {
    vi.mocked(createTool).mockResolvedValue(toolRecord('running', 10))
    vi.mocked(getTool).mockReturnValue(new Promise(() => {}))
    vi.mocked(cancelTool).mockResolvedValue('cancelled')

    await startToolRun(body())

    const { result } = renderHook(() => {
      return useUpscaleRun(downloadStub())
    })

    await act(async () => {
      await result.current.cancel(['record-one'])
    })

    expect(activeToolRunsFor('record-one')).toEqual([])
  })

  it('keeps an unconfirmed cancel visible as cancel_unconfirmed', async () => {
    vi.mocked(createTool).mockResolvedValue(toolRecord('running', 10))
    vi.mocked(getTool).mockReturnValue(new Promise(() => {}))
    vi.mocked(cancelTool).mockResolvedValue('unconfirmed')

    await startToolRun(body())

    const { result } = renderHook(() => {
      return useUpscaleRun(downloadStub())
    })

    await act(async () => {
      await result.current.cancel(['record-one'])
    })

    const [view] = activeToolRunsFor('record-one')

    expect(view?.status).toBe('cancel_unconfirmed')
  })

  it('does not re-add a dismissed run when a poll response lands', async () => {
    const poll = Promise.withResolvers<ToolRecord>()

    vi.mocked(createTool).mockResolvedValue(toolRecord('running', 10))
    vi.mocked(getTool).mockReturnValue(poll.promise)
    vi.mocked(cancelTool).mockResolvedValue('cancelled')

    await startToolRun(body())

    const { result } = renderHook(() => {
      return useUpscaleRun(downloadStub())
    })

    await act(async () => {
      await result.current.cancel(['record-one'])
    })

    expect(runEntries.has('tool-one')).toBe(false)

    await act(async () => {
      poll.resolve(toolRecord('running', 60))
      await Promise.resolve()
    })

    expect(runEntries.has('tool-one')).toBe(false)
    expect(runMeta.has('tool-one')).toBe(false)
    expect(activeToolRunsFor('record-one')).toEqual([])
  })
})
