'use client'

import { isNil } from 'lodash-es'

import type { ModelTier } from '@/core/models/model-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

const MODEL_TIER_LABELS: Record<ModelTier, string> = {
  fast: 'Fast',
  balanced: 'Balanced',
  anime: 'Anime',
  quality: 'Quality',
  faces: 'Faces',
  denoise: 'Denoise',
  colorize: 'Colorize',
}

// Fast, then Quality, then Anime, so a Quality upscaler sits above Anime.
const TIER_RANK: Record<ModelTier, number> = {
  fast: 0,
  balanced: 1,
  quality: 2,
  anime: 3,
  faces: 4,
  denoise: 5,
  colorize: 6,
}

/**
 * Stable radio value for one availability entry.
 */
export function toolSourceKey(source: ToolAvailabilityEntry): string {
  return `${source.engine}:${source.endpointId ?? ''}:${source.modelId}`
}

export function toolSourceKeyOrNull(source: ToolAvailabilityEntry | null): string | null {
  if (isNil(source)) {
    return null
  }

  return toolSourceKey(source)
}

export function modelOptionLabelOrNone(source: ToolAvailabilityEntry | null): string {
  if (isNil(source)) {
    return 'No model'
  }

  return modelOptionLabel(source)
}

/**
 * First matching source, then the role default, then the first available one.
 */
interface PickToolSourceParams {
  sources: ToolAvailabilityEntry[]
  sourceKey: string | null
  defaultModelId?: string | null
}

export function pickToolSource(params: PickToolSourceParams): ToolAvailabilityEntry | null {
  const { sources, sourceKey, defaultModelId = null } = params

  const selected = sources.find((source) => {
    return toolSourceKey(source) === sourceKey
  })

  if (!isNil(selected)) {
    return selected
  }

  if (!isNil(defaultModelId)) {
    const preferred = sources.find((source) => {
      return source.engine === 'builtin' && source.modelId === defaultModelId
    })

    if (!isNil(preferred)) {
      return preferred
    }
  }

  return sources[0] ?? null
}

/**
 * Built-in tiers first, custom engines last.
 */
export function sortToolSources(
  sources: readonly ToolAvailabilityEntry[] | null | undefined,
): ToolAvailabilityEntry[] {
  if (!Array.isArray(sources)) {
    return []
  }

  return [...sources].sort((left, right) => {
    const leftRank = tierRank(left)
    const rightRank = tierRank(right)

    if (leftRank !== rightRank) {
      return leftRank - rightRank
    }

    return left.title.localeCompare(right.title)
  })
}

function tierRank(source: ToolAvailabilityEntry): number {
  if (isNil(source.tier)) {
    if (source.engine === 'builtin') {
      return 98
    }

    return 99
  }

  return TIER_RANK[source.tier]
}

export function modelOptionLabel(source: ToolAvailabilityEntry): string {
  if (source.engine === 'custom') {
    return source.title
  }

  if (isNil(source.tier)) {
    return source.title
  }

  return MODEL_TIER_LABELS[source.tier]
}
