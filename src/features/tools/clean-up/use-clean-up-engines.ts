'use client'

import { useState } from 'react'
import { isNil, uniqBy } from 'lodash-es'
import useSWR from 'swr'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import {
  pickToolSource,
  sortToolSources,
  toolSourceKey,
  toolSourceKeyOrNull,
} from '@/features/tools/tool-sources'
import { useBuiltinModels } from '@/features/tools/use-builtin-models'
import { CLEAN_UP_ENGINES_KEY, toolsAvailableKey } from '@/lib/api/swr-keys'
import { availableTools, cleanUpEngines } from '@/lib/api/tools'

/**
 * Built-in clean up engines, the server fetches the model pack on first run.
 */
const CLEAN_UP_BUILTIN_ENTRIES: ToolAvailabilityEntry[] = [
  {
    role: 'inpaint',
    engine: 'builtin',
    endpointId: null,
    modelId: 'migan-512',
    title: 'Fast',
    kind: 'image',
    maskMax: 1,
    priceUsd: null,
    tier: 'fast',
    installed: true,
    outdated: false,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [],
    restore: null,
    fps: null,
  },
  {
    role: 'inpaint',
    engine: 'builtin',
    endpointId: null,
    modelId: 'lama-fp32',
    title: 'Quality',
    kind: 'image',
    maskMax: 1,
    priceUsd: null,
    tier: 'quality',
    installed: true,
    outdated: false,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: [],
    restore: null,
    fps: null,
  },
]

export interface CleanUpEnginesState {
  sources: ToolAvailabilityEntry[]
  selectedKey: string | null
  selected: ToolAvailabilityEntry | null
  onSelect: (value: string) => void
}

function isCustom(source: ToolAvailabilityEntry): boolean {
  return source.engine === 'custom'
}

/**
 * Fast and Quality first, then the custom engines that accept a mask.
 */
export function useCleanUpEngines(
  initialSource: ToolAvailabilityEntry | null,
): CleanUpEnginesState {
  const [selectedKey, setSelectedKey] = useState<string | null>(() => {
    return toolSourceKeyOrNull(initialSource)
  })

  const models = useBuiltinModels()

  const { data: customEngines } = useSWR(CLEAN_UP_ENGINES_KEY, cleanUpEngines)

  const { data: legacyEngines } = useSWR(
    toolsAvailableKey({ role: 'inpaint', kind: 'image' }),
    () => {
      return availableTools({ role: 'inpaint', kind: 'image' })
    },
  )

  const builtins = CLEAN_UP_BUILTIN_ENTRIES.map((entry) => {
    const model = models.find((candidate) => {
      return candidate.id === entry.modelId
    })

    if (isNil(model)) {
      return { ...entry, installed: false, outdated: false }
    }

    return {
      ...entry,
      installed: model.state === 'installed',
      outdated: model.state === 'outdated',
      sizeBytes: model.totalBytes,
    }
  })

  const custom = uniqBy(
    [...(customEngines ?? []), ...(legacyEngines ?? [])].filter(isCustom),
    toolSourceKey,
  )

  const sources = sortToolSources([...builtins, ...custom])

  const selected = pickToolSource({
    sources,
    sourceKey: selectedKey,
    defaultModelId: 'migan-512',
  })

  return { sources, selectedKey, selected, onSelect: setSelectedKey }
}
