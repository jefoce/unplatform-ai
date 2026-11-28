'use client'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { PanelSourceRow } from './panel-source-row'
import { toolSourceKey } from './tool-sources'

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

  return (
    <div role="radiogroup" aria-label="Tool engine" className="space-y-1">
      {props.isLoading && <p className="px-2 text-xs text-fg-3">Loading models</p>}

      {props.sources.map((source) => {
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
      })}
    </div>
  )
}
