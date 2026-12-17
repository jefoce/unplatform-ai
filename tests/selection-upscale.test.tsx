// @vitest-environment jsdom

import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import {
  rememberEditVersions,
  useHistoryVersionStore,
} from '@/features/shared/history-version-store'
import { useUpscalePanel } from '@/features/tools/panels/use-upscale-panel'
import type { ImageGridItem } from '@/lib/feed/output-items'

import { imageItem, savedOutput } from './helpers/image-details-fixture'

vi.mock('@/features/tools/use-tool-sources', () => {
  const source = {
    role: 'upscale',
    engine: 'builtin',
    endpointId: null,
    modelId: 'realesrgan-x4',
    title: 'Upscaler',
    kind: 'image',
    maskMax: 0,
    priceUsd: null,
    tier: null,
    installed: true,
    outdated: false,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [],
    restore: null,
    fps: null,
  } satisfies ToolAvailabilityEntry

  return {
    useToolSources: () => {
      return {
        isLoading: false,
        upscaleSources: [source],
        mattingSources: [],
        segmentSources: [],
        restoreSources: [],
        blurSources: [],
        smoothSources: [],
        depthSources: [],
        cleanUpSources: [],
      }
    },
  }
})

vi.mock('@/features/tools/use-tool-model-download', () => {
  return {
    useToolModelDownload: () => {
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
    },
  }
})

vi.mock('@/features/tools/use-upscale-run', () => {
  return {
    useUpscaleRun: () => {
      return { isRunning: false, progress: null, run: vi.fn(), cancel: vi.fn() }
    },
  }
})

function version(id: string, width: number, height: number, toolId = 'upscale'): EditVersion {
  return {
    id,
    parentId: null,
    toolId,
    file: `edits/record/${id}.png`,
    width,
    height,
    hasAlpha: false,
    label: 'Original',
    createdAt: '2026-12-09T20:48:00.000Z',
    status: 'completed',
  }
}

function withCover(item: ImageGridItem, coverId: string): ImageGridItem {
  return {
    ...item,
    source: { ...item.source, edits: { count: 1, coverId } },
  }
}

describe('selection upscale sizes', () => {
  afterEach(() => {
    cleanup()
    useHistoryVersionStore.getState().clear()
  })

  it('reads each selected item from its run version', () => {
    const first = imageItem({ outputs: [savedOutput(null, 640, 640)] })

    const second = {
      ...imageItem({ outputs: [savedOutput(null, 640, 640)] }),
      recordId: 'record-2',
    }

    rememberEditVersions(first.recordId, [version('v1', 1280, 1280)])
    rememberEditVersions('record-2', [version('v2', 2560, 2560)])

    const { result } = renderHook(() => {
      return useUpscalePanel({
        item: first,
        items: [first, second],
        versionId: null,
        onClose: () => {},
      })
    })

    expect(result.current.resultSizes).toEqual([
      { width: 2560, height: 2560, cappedFrom: null },
      { width: 5120, height: 5120, cappedFrom: null },
    ])
  })

  it('waits for a cover version instead of doubling the saved output', () => {
    const coverId = 'cover-1'
    const item = withCover(imageItem({ outputs: [savedOutput(null, 640, 640)] }), coverId)

    const { result } = renderHook(() => {
      return useUpscalePanel({ item, items: [item], versionId: null, onClose: () => {} })
    })

    expect(result.current.resultSizes).toEqual([])
    expect(result.current.isDisabled).toBe(true)

    act(() => {
      rememberEditVersions(item.recordId, [version(coverId, 2560, 2560)])
    })

    expect(result.current.resultSizes).toEqual([{ width: 5120, height: 5120, cappedFrom: null }])
    expect(result.current.isDisabled).toBe(false)
  })

  it('resolves a version id that is a run id through its toolId', () => {
    const item = imageItem({ outputs: [savedOutput(null, 640, 640)] })

    rememberEditVersions(item.recordId, [version('v1', 2560, 2560, 'run-1')])

    const { result } = renderHook(() => {
      return useUpscalePanel({ item, versionId: 'run-1', onClose: () => {} })
    })

    expect(result.current.resultSizes).toEqual([{ width: 5120, height: 5120, cappedFrom: null }])
  })
})
