'use client'

import { isNil } from 'lodash-es'

import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { CheckItem } from '@/ui/CheckItem'

import { pickToolSource, toolSourceKey, ToolSources } from './tool-sources'

const EDGE_OPTIONS = [
  { value: 'soft', label: 'Soft edge', detail: 'Feathered alpha from the mask' },
  { value: 'hard', label: 'Hard edge', detail: 'Binary alpha cut at the midpoint' },
] as const

function edgeOf(value: string): ToolEdgeMode | null {
  if (value === 'soft') {
    return 'soft'
  }

  if (value === 'hard') {
    return 'hard'
  }

  return null
}

interface MattingOptionsProps {
  sources: ToolAvailabilityEntry[]
  source: ToolAvailabilityEntry | null
  edge: ToolEdgeMode
  onSourceChange: (source: ToolAvailabilityEntry) => void
  onEdgeChange: (edge: ToolEdgeMode) => void
}

/**
 * Source and edge pickers for one background removal.
 */
export function MattingOptions(props: MattingOptionsProps) {
  const { sources, source, edge } = props
  let selectedKey: string | null = null

  if (!isNil(source)) {
    selectedKey = toolSourceKey(source)
  }

  const handleSelectSource = (value: string) => {
    const nextSource = pickToolSource(sources, value)

    if (!isNil(nextSource)) {
      props.onSourceChange(nextSource)
    }
  }

  const handleSelectEdge = (value: string) => {
    const nextEdge = edgeOf(value)

    if (!isNil(nextEdge)) {
      props.onEdgeChange(nextEdge)
    }
  }

  return (
    <>
      <p className="px-2 pt-1 text-xs font-medium text-fg-2">Source</p>
      <ToolSources
        sources={sources}
        selectedKey={selectedKey}
        label="Background remover"
        emptyText="No background remover is available."
        onSelect={handleSelectSource}
      />

      <div role="radiogroup" aria-label="Edge" className="space-y-1">
        {EDGE_OPTIONS.map((option) => {
          return (
            <CheckItem
              key={option.value}
              value={option.value}
              label={option.label}
              detail={option.detail}
              isChecked={option.value === edge}
              onSelect={handleSelectEdge}
            />
          )
        })}
      </div>
    </>
  )
}
