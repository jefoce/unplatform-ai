'use client'

import { isNil } from 'lodash-es'

import { defaultModelIdForToolRole } from '@/core/models/model-types'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { ModelSelect } from './model-select'
import { OptionRow } from './option-row'
import { pickToolSource, toolSourceKeyOrNull } from './tool-sources'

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
  isLoading: boolean
  onSourceChange: (source: ToolAvailabilityEntry) => void
  onEdgeChange: (edge: ToolEdgeMode) => void
  onDownload: (modelId: string) => void
}

/**
 * Source and edge pickers for one background removal.
 */
export function MattingOptions(props: MattingOptionsProps) {
  const { sources, source, edge } = props
  const role = sources[0]?.role ?? 'remove_background'
  const defaultModelId = defaultModelIdForToolRole(role)

  const handleSelectSource = (value: string) => {
    const nextSource = pickToolSource({ sources, sourceKey: value, defaultModelId })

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

  const selectedSourceKey = toolSourceKeyOrNull(source)

  return (
    <>
      <ModelSelect
        sources={sources}
        selectedKey={selectedSourceKey}
        defaultModelId={defaultModelId}
        label="Background remover model"
        emptyText="No background remover is available."
        isLoading={props.isLoading}
        onSelect={handleSelectSource}
        onDownload={props.onDownload}
      />

      <div role="radiogroup" aria-label="Edge" className="space-y-1">
        {EDGE_OPTIONS.map((option) => {
          const handleSelect = () => {
            handleSelectEdge(option.value)
          }

          return (
            <OptionRow
              key={option.value}
              selected={option.value === edge}
              title={option.label}
              subtitle={option.detail}
              onSelect={handleSelect}
            />
          )
        })}
      </div>
    </>
  )
}
