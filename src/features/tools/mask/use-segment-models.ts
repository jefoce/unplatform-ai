'use client'

import { useState } from 'react'
import useSWR from 'swr'

import { defaultModelIdForToolRole } from '@/core/models/model-types'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { toolsAvailableKey } from '@/lib/api/swr-keys'
import { availableTools } from '@/lib/api/tools'

import { pickToolSource, sortToolSources } from '../tool-sources'

export interface SegmentModelsState {
  sources: ToolAvailabilityEntry[]
  selected: ToolAvailabilityEntry | null
  selectedKey: string | null
  onSelect: (value: string) => void
}

/**
 * Built-in segment tiers plus custom engines for the mask editor.
 */
export function useSegmentModels(): SegmentModelsState {
  const [selectedKey, setSelectedKey] = useState<string | null>(null)

  const { data } = useSWR(toolsAvailableKey({ role: 'segment', kind: 'image' }), () => {
    return availableTools({ role: 'segment', kind: 'image' })
  })

  const sources = sortToolSources(data ?? [])

  const selected = pickToolSource({
    sources,
    sourceKey: selectedKey,
    defaultModelId: defaultModelIdForToolRole('segment'),
  })

  return { sources, selected, selectedKey, onSelect: setSelectedKey }
}
