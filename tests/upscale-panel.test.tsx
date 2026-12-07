// @vitest-environment jsdom

import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { useUpscalePanel } from '@/features/tools/panels/use-upscale-panel'

import { item } from './helpers/history'

const mocks = vi.hoisted(() => {
  return {
    source: {
      role: 'upscale_video',
      engine: 'custom',
      provider: 'openrouter',
      endpointId: 'endpoint-1',
      modelId: 'custom-upscale',
      title: 'Custom',
      kind: 'video',
      maskMax: 0,
      tier: null,
      installed: true,
      minFreeMemoryMb: null,
      sizeBytes: null,
      toolOptions: [{ name: 'scale', kind: 'choice', choices: ['x4'] }],
      restore: null,
      fps: null,
    },
  }
})

vi.mock('@/features/tools/use-tool-sources', () => {
  return {
    useToolSources: () => {
      return {
        isLoading: false,
        upscaleSources: [mocks.source],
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

describe('use upscale panel', () => {
  afterEach(() => {
    cleanup()
  })

  it('builds the targets from the custom scale options', () => {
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
})
