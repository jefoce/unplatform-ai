// @vitest-environment jsdom

import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import {
  rememberEditVersions,
  useHistoryVersionStore,
} from '@/features/shared/history-version-store'
import { useUpscalePanel } from '@/features/tools/panels/use-upscale-panel'

import { imageItem, savedOutput } from './helpers/image-details-fixture'

vi.mock('@/features/tools/use-tool-sources', () => {
  const source = {
    role: 'upscale',
    engine: 'builtin',
    provider: null,
    endpointId: null,
    modelId: 'realesrgan-x4',
    title: 'Upscaler',
    kind: 'image',
    maskMax: 0,
    tier: null,
    installed: true,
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
})
