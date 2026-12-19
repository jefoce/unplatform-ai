'use client'

import { isEmpty } from 'lodash-es'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { PanelSourceRow } from './panel-source-row'
import { ToolGroupHeader } from './tool-group-header'
import { isBuiltinSource, toolSourceKey } from './tool-sources'

interface ToolSourceRowsProps {
  sources: ToolAvailabilityEntry[]
  isLoading: boolean
  selectedKey: string | null
  onSelect: (source: ToolAvailabilityEntry) => void
}

/**
 * Built-in engine first, custom engines after it.
 */
export function ToolSourceRows(props: ToolSourceRowsProps) {
  if (props.sources.length <= 1 && !props.isLoading) {
    return null
  }

  const builtin = props.sources.filter(isBuiltinSource)

  const custom = props.sources.filter((source) => {
    return !isBuiltinSource(source)
  })

  const renderRow = (source: ToolAvailabilityEntry) => {
    const sourceKey = toolSourceKey(source)

    return (
      <PanelSourceRow
        key={sourceKey}
        source={source}
        description={null}
        isSelected={props.selectedKey === sourceKey}
        onSelect={props.onSelect}
      />
    )
  }

  return (
    <div role="radiogroup" aria-label="Tool engine" className="space-y-1">
      {props.isLoading && <p className="px-2 text-xs text-fg-3">Loading models</p>}

      {!isEmpty(builtin) && <ToolGroupHeader label="Built in" />}

      {builtin.map(renderRow)}

      {!isEmpty(custom) && <ToolGroupHeader label="ComfyUI" />}

      {custom.map(renderRow)}
    </div>
  )
}
