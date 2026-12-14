import { describe, expect, it } from 'vitest'

import type { ModelTier } from '@/core/models/model-constants'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { modelOptionLabel, sortToolSources } from '@/features/tools/tool-sources'

interface SourceParams {
  modelId: string
  tier: ModelTier | null
  engine?: ToolAvailabilityEntry['engine']
  title?: string
}

function source(params: SourceParams): ToolAvailabilityEntry {
  const { modelId, tier, engine = 'builtin', title = '' } = params

  return {
    role: 'upscale',
    engine,
    provider: null,
    endpointId: null,
    modelId,
    title,
    kind: 'image',
    maskMax: 0,
    priceUsd: null,
    tier,
    installed: true,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [],
    restore: null,
    fps: null,
  }
}

function labels(entries: ToolAvailabilityEntry[]): string[] {
  return sortToolSources(entries).map((entry) => {
    return modelOptionLabel(entry)
  })
}

describe('upscale tier order', () => {
  it('lists Fast, Quality and Anime, then the custom engines', () => {
    const entries = [
      source({ modelId: 'anime', tier: 'anime' }),
      source({ modelId: 'comfy', tier: null, engine: 'custom', title: 'SeedVR2 3B' }),
      source({ modelId: 'fast', tier: 'fast' }),
      source({ modelId: 'quality', tier: 'quality' }),
    ]

    expect(labels(entries)).toEqual(['Fast', 'Quality', 'Anime', 'ComfyUI · SeedVR2 3B'])
  })

  it('hides Quality when no quality upscaler is present', () => {
    const entries = [
      source({ modelId: 'anime', tier: 'anime' }),
      source({ modelId: 'fast', tier: 'fast' }),
    ]

    expect(labels(entries)).toEqual(['Fast', 'Anime'])
  })
})
