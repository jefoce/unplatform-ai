'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import type { ModelTier } from '@/core/models/model-constants'
import { modelTierLabel } from '@/core/models/model-types'
import { RESTORE_KIND_SPEC } from '@/core/tools/tool-option-choice-specs'
import { toolEngineKey } from '@/core/tools/tool-option-specs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { ModelStateLabel } from '@/features/models/ModelStateLabel'
import { formatBytes } from '@/lib/format'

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
  return toolEngineKey(source)
}

export function toolSourceKeyOrNull(source: ToolAvailabilityEntry | null): string | null {
  if (isNil(source)) {
    return null
  }

  return toolSourceKey(source)
}

/**
 * A custom engine the catalog could not reach. Its picker row is disabled.
 */
export function isSourceUnavailable(source: ToolAvailabilityEntry): boolean {
  return !isNil(source.reason)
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

export function isRestoreSource(source: ToolAvailabilityEntry): boolean {
  return source.role === 'restore' || source.role === 'restore_video'
}

export function modelOptionLabel(source: ToolAvailabilityEntry): string {
  if (source.engine === 'custom') {
    return source.restore?.label ?? source.title
  }

  return modelTierLabel(source.tier) ?? source.title
}

/**
 * Short model name for a narrow settings chip.
 * A custom engine or an untiered built-in pack uses the first word of its title.
 */
export function modelChipLabel(source: ToolAvailabilityEntry): string {
  const label = modelOptionLabel(source)

  if (source.engine === 'builtin' && !isNil(source.tier)) {
    return label
  }

  const [firstWord] = label.split(' ')

  return firstWord ?? label
}

export function toolOptionDescription(source: ToolAvailabilityEntry): string | null {
  if (isRestoreSource(source)) {
    const choice = RESTORE_KIND_SPEC.choices.find((candidate) => {
      return candidate.value === source.tier
    })

    if (source.engine === 'custom') {
      return source.restore?.description ?? null
    }

    return choice?.detail ?? null
  }

  return null
}

export function toolOptionDetail(source: ToolAvailabilityEntry): ReactNode {
  if (source.engine === 'custom') {
    return source.reason ?? 'Custom engine'
  }

  if (isRestoreSource(source) && !isNil(source.sizeBytes)) {
    if (source.installed) {
      return (
        <>
          <ModelStateLabel state="installed" className="text-fg-3" /> ·{' '}
          {formatBytes(source.sizeBytes)}
        </>
      )
    }

    if (source.outdated) {
      return (
        <>
          <ModelStateLabel state="outdated" className="text-fg-3" /> ·{' '}
          {formatBytes(source.sizeBytes)}
        </>
      )
    }

    return `Download ${formatBytes(source.sizeBytes)}`
  }

  if (source.outdated) {
    return <ModelStateLabel state="outdated" className="text-fg-3" />
  }

  const state = source.installed ? 'installed' : 'absent'

  return <ModelStateLabel state={state} className="text-fg-3" />
}

export function isBuiltinSource(source: ToolAvailabilityEntry): boolean {
  return source.engine === 'builtin'
}
