'use client'

import { isNil } from 'lodash-es'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { CheckItem } from '@/ui/CheckItem'

/**
 * Stable radio value for one availability entry.
 */
export function toolSourceKey(source: ToolAvailabilityEntry): string {
  return `${source.engine}:${source.endpointId ?? ''}:${source.modelId}`
}

/**
 * First matching source, falling back to the first available one.
 */
export function pickToolSource(
  sources: ToolAvailabilityEntry[],
  sourceKey: string | null,
): ToolAvailabilityEntry | null {
  const selected = sources.find((source) => {
    return toolSourceKey(source) === sourceKey
  })

  if (!isNil(selected)) {
    return selected
  }

  return sources[0] ?? null
}

function sourceLabel(source: ToolAvailabilityEntry): string {
  if (source.engine === 'builtin') {
    return 'Built in'
  }

  return 'Custom'
}

interface ToolSourcesProps {
  sources: ToolAvailabilityEntry[]
  selectedKey: string | null
  label: string
  emptyText: string
  onSelect: (value: string) => void
}

/**
 * Source radios for the built-in and custom tools of one role.
 */
export function ToolSources(props: ToolSourcesProps) {
  const { sources, selectedKey, label, emptyText } = props

  if (sources.length === 0) {
    return <p className="px-2 pb-1 text-xxs text-fg-3">{emptyText}</p>
  }

  return (
    <div role="radiogroup" aria-label={label} className="space-y-1">
      {sources.map((source) => {
        return (
          <CheckItem
            key={toolSourceKey(source)}
            value={toolSourceKey(source)}
            label={sourceLabel(source)}
            detail={source.title}
            isChecked={toolSourceKey(source) === selectedKey}
            onSelect={props.onSelect}
          />
        )
      })}
    </div>
  )
}
