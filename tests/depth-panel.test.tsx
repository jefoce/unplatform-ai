// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DEPTH_MODEL_ID } from '@/core/tools/depth-map'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useDepthPanel } from '@/features/tools/panels/use-depth-panel'

import { item } from './helpers/history'

const mocks = vi.hoisted(() => {
  return {
    sources: [] as ToolAvailabilityEntry[],
    runDepth: vi.fn(),
    check: vi.fn(),
  }
})

vi.mock('@/features/tools/use-tool-sources', () => {
  return {
    useToolSources: () => {
      return {
        isLoading: false,
        upscaleSources: [],
        mattingSources: [],
        segmentSources: [],
        restoreSources: [],
        blurSources: [],
        smoothSources: [],
        depthSources: mocks.sources,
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
        check: mocks.check,
        openFor: vi.fn(),
        close: vi.fn(),
        confirm: vi.fn(),
        cancel: vi.fn(),
        retry: vi.fn(),
      }
    },
  }
})

vi.mock('@/features/tools/use-tool-runs', () => {
  return {
    useToolRuns: () => {
      return {
        isRestoreRunning: false,
        isBlurRunning: false,
        isSmoothRunning: false,
        runRestore: vi.fn(),
        runBlur: vi.fn(),
        runSmooth: vi.fn(),
        runDepth: mocks.runDepth,
      }
    },
  }
})

function sourceOf(overrides: Partial<ToolAvailabilityEntry>): ToolAvailabilityEntry {
  return {
    role: 'depth_map',
    engine: 'custom',
    endpointId: 'endpoint-one',
    modelId: 'depth-custom',
    title: 'Custom Depth',
    kind: 'video',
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
    ...overrides,
  }
}

beforeEach(() => {
  mocks.runDepth.mockReset()
  mocks.runDepth.mockResolvedValue(null)
  mocks.check.mockReset()

  mocks.check.mockImplementation((params: { onReady: () => void }) => {
    params.onReady()
  })
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('use depth panel', () => {
  it('selects a custom depth engine and sends its detail and options', () => {
    const builtin = sourceOf({
      engine: 'builtin',
      endpointId: null,
      modelId: DEPTH_MODEL_ID,
      title: 'Depth Anything',
    })

    const custom = sourceOf({
      toolOptions: [
        { name: 'depth_map.detail', kind: 'choice', choices: ['high'] },
        {
          name: 'quality',
          kind: 'choice',
          label: 'Quality',
          choices: ['fast', 'deep'],
          default: 'deep',
        },
      ],
    })

    mocks.sources = [builtin, custom]

    const { result } = renderHook(() => {
      return useDepthPanel({ item: item('video-1'), versionId: null })
    })

    expect(result.current.selectedKey).toBe('builtin::depth-anything-3-small')

    act(() => {
      result.current.handleSourceSelect(custom)
    })

    expect(
      result.current.detailChoices.map((choice) => {
        return choice.value
      }),
    ).toEqual(['high'])

    expect(result.current.detail).toBe('high')

    expect(
      result.current.extraOptions.map((option) => {
        return option.name
      }),
    ).toEqual(['quality'])

    expect(result.current.optionValues).toEqual({ quality: 'deep' })

    act(() => {
      result.current.handleRun()
    })

    expect(mocks.check).toHaveBeenCalledWith(expect.objectContaining({ modelIds: [] }))

    expect(mocks.runDepth).toHaveBeenCalledWith(
      { invert: false, detail: 'high' },
      { source: custom, toolOptions: { quality: 'deep' } },
    )
  })
})
