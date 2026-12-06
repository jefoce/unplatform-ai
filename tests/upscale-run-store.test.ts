// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolCreateBody } from '@/core/api/tools'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { runEntries, runMeta, startToolRun, useToolRunStore } from '@/features/tools/tool-run'
import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'
import { useUpscaleRun } from '@/features/tools/use-upscale-run'
import { createTool, getTool } from '@/lib/api/tools'

import { required } from './helpers/required'

vi.mock('@/lib/api/tools', () => {
  return { createTool: vi.fn(), getTool: vi.fn() }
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
})
