// @vitest-environment jsdom

import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { upscaleSummaryLabel } from '@/core/tools/upscale/result-size'
import {
  rememberEditVersions,
  useHistoryVersionStore,
} from '@/features/shared/history-version-store'
import { useUpscalePanel } from '@/features/tools/panels/use-upscale-panel'

import { item } from './helpers/history'
import { imageItem, savedOutput } from './helpers/image-details-fixture'

const mocks = vi.hoisted(() => {
  return {
    sources: [] as ToolAvailabilityEntry[],
  }
})

vi.mock('@/features/tools/use-tool-sources', () => {
  return {
    useToolSources: () => {
      return {
        isLoading: false,
        upscaleSources: mocks.sources,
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

function customVideoSource(): ToolAvailabilityEntry {
  return {
    role: 'upscale_video',
    engine: 'custom',
    endpointId: 'endpoint-1',
    modelId: 'custom-upscale',
    title: 'Custom',
    kind: 'video',
    maskMax: 0,
    priceUsd: null,
    tier: null,
    installed: true,
    outdated: false,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [{ name: 'scale', kind: 'choice', choices: ['x4'] }],
    restore: null,
    fps: null,
  }
}

function builtinImageSource(): ToolAvailabilityEntry {
  return {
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
  }
}

function version(id: string, width: number, height: number): EditVersion {
  return {
    id,
    parentId: null,
    toolId: 'upscale',
    file: `edits/record/${id}.png`,
    width,
    height,
    hasAlpha: false,
    label: 'Original',
    createdAt: '2026-12-09T20:48:00.000Z',
    status: 'completed',
  }
}

describe('use upscale panel', () => {
  afterEach(() => {
    cleanup()
    useHistoryVersionStore.getState().clear()
  })

  it('builds the targets from the custom scale options', () => {
    mocks.sources = [customVideoSource()]

    const { result } = renderHook(() => {
      return useUpscalePanel({
        item: item('video-1'),
        versionId: null,
        onClose: () => {},
      })
    })

    expect(result.current.targets).toEqual([{ scale: 4, enabled: true, reason: null }])
    expect(result.current.selectedScale).toBe(4)
  })

  it('keeps the scale row visible for a custom engine without a scale option', () => {
    const source = customVideoSource()

    source.toolOptions = []
    mocks.sources = [source]

    const { result } = renderHook(() => {
      return useUpscalePanel({
        item: item('video-1'),
        versionId: null,
        onClose: () => {},
      })
    })

    expect(result.current.isTargetVisible).toBe(true)

    expect(
      result.current.targets.map((target) => {
        return target.scale
      }),
    ).toEqual([2, 4])
  })

  it('reads the result size from the run version, not the saved output', () => {
    mocks.sources = [builtinImageSource()]
    const record = imageItem({ outputs: [savedOutput(null, 1280, 1280)] })

    rememberEditVersions(record.recordId, [version('v4', 2560, 2560)])

    const { result } = renderHook(() => {
      return useUpscalePanel({
        item: record,
        versionId: 'v4',
        onClose: () => {},
      })
    })

    expect(result.current.resultSize).toEqual({ width: 5120, height: 5120, cappedFrom: null })
  })

  it('keeps the saved source size while an upscale run is pending', () => {
    mocks.sources = [builtinImageSource()]
    const record = imageItem({ outputs: [savedOutput(null, 1280, 1280)] })
    const runId = 'run-pending'

    act(() => {
      useHistoryVersionStore.getState().openVersion({ recordId: record.recordId, versionId: runId })
    })

    const { result } = renderHook(() => {
      return useUpscalePanel({
        item: record,
        versionId: runId,
        onClose: () => {},
      })
    })

    expect(result.current.resultSize).toEqual({ width: 2560, height: 2560, cappedFrom: null })
    expect(upscaleSummaryLabel(result.current.resultSizes)).toBe('Result 2560 × 2560')
    expect(result.current.isDisabled).toBe(false)
  })
})
