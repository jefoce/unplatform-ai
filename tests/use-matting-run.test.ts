// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { toast } from 'sonner'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolRecord } from '@/core/schemas/tool-record'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import type { MattingRunRequest } from '@/features/tools/matting-action'
import { runEntries, runMeta, useToolRunStore } from '@/features/tools/tool-run'
import type { ToolModelDownload } from '@/features/tools/use-tool-model-download'
import { useMattingRun } from '@/features/tools/use-matting-run'
import { cancelTool, createTool, getTool } from '@/lib/api/tools'

import { imageItem } from './helpers/image-details-fixture'

vi.mock('sonner', () => {
  return { toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() } }
})

vi.mock('@/lib/api/tools', () => {
  return {
    cancelTool: vi.fn(),
    createTool: vi.fn(),
    getTool: vi.fn(),
    listTools: vi.fn(),
    removeTool: vi.fn(),
  }
})

vi.mock('@/lib/history-feed-refresh', () => {
  return { refreshHistoryFeeds: vi.fn(async () => {}) }
})

vi.mock('@/lib/image-feed-refresh', () => {
  return { refreshImages: vi.fn(async () => {}) }
})

vi.mock('@/lib/api/edits', () => {
  return { getEditStack: vi.fn(), setEditVersionEdge: vi.fn() }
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

function mattingSource(): ToolAvailabilityEntry {
  return {
    role: 'remove_background',
    engine: 'builtin',
    endpointId: null,
    modelId: 'u2net',
    title: 'u2net',
    kind: 'image',
    maskMax: 0,
    priceUsd: null,
    tier: 'fast',
    installed: true,
    outdated: false,
    minFreeMemoryMb: 2048,
    sizeBytes: 165_687_840,
    toolOptions: [],
    restore: null,
    fps: null,
  }
}

function mattingRecord(status: ToolRecord['status']): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: 'tool-one',
    createdAt: now,
    updatedAt: now,
    role: 'remove_background',
    engine: 'builtin',
    source: { recordKind: 'image', recordId: 'record-one', outputId: 'version-one' },
    fromVersionId: null,
    inputs: { edge: 'soft', modelId: 'u2net' },
    outputs: [],
    status,
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'mock' },
  }
}

function mattingRequest(): MattingRunRequest {
  return { item: imageItem(), source: mattingSource(), edge: 'soft' }
}

beforeEach(() => {
  runEntries.clear()
  runMeta.clear()
  useToolRunStore.setState({ version: 0 })
  useHistoryVersionStore.setState({ viewed: null })
  useHistoryViewerStore.setState({ selectedId: null })
  vi.mocked(cancelTool).mockReset()
  vi.mocked(createTool).mockReset()
  vi.mocked(getTool).mockReset()
  vi.mocked(toast.error).mockReset()
})

afterEach(() => {
  cleanup()
})

describe('useMattingRun', () => {
  it('does not report a failure when the run was cancelled', async () => {
    vi.mocked(createTool).mockResolvedValue(mattingRecord('running'))
    vi.mocked(getTool).mockResolvedValue(mattingRecord('cancelled'))

    const { result } = renderHook(() => {
      return useMattingRun(downloadStub())
    })

    await act(async () => {
      await result.current.run([mattingRequest()])
    })

    expect(toast.error).not.toHaveBeenCalled()
    expect(result.current.versionId).toBeNull()
    expect(result.current.isRunning).toBe(false)
  })

  it('does not report a failure when the cancel is unconfirmed', async () => {
    vi.mocked(createTool).mockResolvedValue(mattingRecord('running'))
    vi.mocked(getTool).mockResolvedValue(mattingRecord('cancel_unconfirmed'))

    const { result } = renderHook(() => {
      return useMattingRun(downloadStub())
    })

    await act(async () => {
      await result.current.run([mattingRequest()])
    })

    expect(toast.error).not.toHaveBeenCalled()
    expect(result.current.versionId).toBeNull()
    expect(result.current.isRunning).toBe(false)
  })

  it('reports a failure for a thrown error', async () => {
    vi.mocked(createTool).mockRejectedValue(new Error('Engine crashed'))

    const { result } = renderHook(() => {
      return useMattingRun(downloadStub())
    })

    await act(async () => {
      await result.current.run([mattingRequest()])
    })

    expect(toast.error).toHaveBeenCalledWith('Engine crashed')
  })
})
