import { act } from '@testing-library/react'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { useVideoToolModeStore } from '@/features/generator/panel/video-tool-mode-store'
import type { ToolSources } from '@/features/tools/use-tool-sources'

export class ResizeObserverStub {
  observe() {}

  unobserve() {}

  disconnect() {}
}

export function entryOf(overrides: Partial<ToolAvailabilityEntry>): ToolAvailabilityEntry {
  return {
    role: 'upscale',
    engine: 'custom',
    endpointId: 'endpoint-one',
    modelId: 'seedvr2-3b',
    title: 'SeedVR2 3B',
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
    ...overrides,
  }
}

export function sourcesOf(overrides: Partial<ToolSources>): ToolSources {
  return {
    isLoading: false,
    upscaleSources: [],
    mattingSources: [],
    segmentSources: [],
    restoreSources: [],
    blurSources: [],
    smoothSources: [],
    depthSources: [],
    cleanUpSources: [],
    ...overrides,
  }
}

export function enterTool(toolKind: 'restore' | 'upscale' | 'blur_background' | 'depth_map'): void {
  const store = useVideoToolModeStore.getState()

  act(() => {
    store.exit()
    store.enter(toolKind)
  })
}
