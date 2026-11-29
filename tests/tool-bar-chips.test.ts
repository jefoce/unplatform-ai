// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { blurLabel, sourcesForTool } from '@/features/generator/generate/ToolBarOptionChips'
import type { ToolSources } from '@/features/tools/use-tool-sources'

const CLEAN_UP_ENTRY: ToolAvailabilityEntry = {
  role: 'clean_up',
  engine: 'builtin',
  provider: null,
  endpointId: null,
  modelId: 'migan-512',
  title: 'Fast',
  kind: 'image',
  maskMax: 1,
  tier: 'fast',
  installed: true,
  minFreeMemoryMb: null,
  sizeBytes: null,
  toolOptions: [],
  restore: null,
  fps: null,
}

function sourcesWithCleanUp(entry: ToolAvailabilityEntry): ToolSources {
  return {
    isLoading: false,
    upscaleSources: [],
    mattingSources: [],
    segmentSources: [],
    restoreSources: [],
    blurSources: [],
    smoothSources: [],
    cleanUpSources: [entry],
  }
}

describe('tool bar option chips', () => {
  it('labels the blur chip with the focus plane', () => {
    expect(blurLabel(40, undefined)).toBe('Blur 40 \u00b7 Focus Auto')
    expect(blurLabel(40, 30)).toBe('Blur 40 \u00b7 Focus 30')
  })

  it('maps clean up to its engine list', () => {
    expect(sourcesForTool(sourcesWithCleanUp(CLEAN_UP_ENTRY), 'clean_up')).toEqual([CLEAN_UP_ENTRY])
  })
})
