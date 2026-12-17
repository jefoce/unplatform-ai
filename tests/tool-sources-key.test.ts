// @vitest-environment jsdom

import { renderHook } from '@testing-library/react'
import useSWR from 'swr'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { ToolAvailabilityEntry, ToolRole } from '@/core/tools/tool-types'
import { useToolSources } from '@/features/tools/use-tool-sources'
import { CLEAN_UP_ENGINES_KEY } from '@/lib/api/swr-keys'

vi.mock('swr', () => {
  return { default: vi.fn() }
})

vi.mock('@/lib/api/tools', () => {
  return { availableTools: vi.fn(), cleanUpEngines: vi.fn() }
})

function source(role: ToolRole, modelId: string): ToolAvailabilityEntry {
  return {
    role,
    engine: 'builtin',
    endpointId: null,
    modelId,
    title: modelId,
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

const ENTRIES = [
  source('upscale', 'upscale-model'),
  source('remove_background', 'matting-model'),
  source('segment', 'segment-model'),
  source('restore', 'restore-model'),
  source('blur_background', 'blur-model'),
  source('smooth_motion', 'smooth-model'),
]

const CLEAN_UP = [source('clean_up', 'clean-up-model')]

describe('tool source availability', () => {
  beforeEach(() => {
    vi.mocked(useSWR).mockImplementation((key) => {
      if (key === CLEAN_UP_ENGINES_KEY) {
        return { data: CLEAN_UP, isLoading: false } as never
      }

      return { data: ENTRIES, isLoading: false } as never
    })
  })

  it('reads every role from one role-less key', () => {
    const { result } = renderHook(() => {
      return useToolSources('image')
    })

    expect(useSWR).toHaveBeenCalledTimes(2)
    expect(vi.mocked(useSWR).mock.calls[0]?.[0]).toBe('/api/tools/available')
    expect(vi.mocked(useSWR).mock.calls[1]?.[0]).toBe(CLEAN_UP_ENGINES_KEY)

    expect(
      result.current.upscaleSources.map((entry) => {
        return entry.modelId
      }),
    ).toEqual(['upscale-model'])

    expect(
      result.current.mattingSources.map((entry) => {
        return entry.modelId
      }),
    ).toEqual(['matting-model'])

    expect(
      result.current.segmentSources.map((entry) => {
        return entry.modelId
      }),
    ).toEqual(['segment-model'])

    expect(
      result.current.restoreSources.map((entry) => {
        return entry.modelId
      }),
    ).toEqual(['restore-model'])

    expect(
      result.current.blurSources.map((entry) => {
        return entry.modelId
      }),
    ).toEqual(['blur-model'])

    expect(
      result.current.smoothSources.map((entry) => {
        return entry.modelId
      }),
    ).toEqual(['smooth-model'])

    expect(
      result.current.cleanUpSources.map((entry) => {
        return entry.modelId
      }),
    ).toEqual(['clean-up-model'])
  })
})
