'use client'

import { isNil } from 'lodash-es'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { CheckItem } from '@/ui/CheckItem'

/**
 * Stable radio value for one availability entry.
 */
export function upscaleSourceKey(source: ToolAvailabilityEntry): string {
  return `${source.engine}:${source.endpointId ?? ''}:${source.modelId}`
}

/**
 * First matching source, falling back to the first available one.
 */
export function pickUpscaleSource(
  sources: ToolAvailabilityEntry[],
  sourceId: string | null,
): ToolAvailabilityEntry | null {
  const selected = sources.find((source) => {
    return upscaleSourceKey(source) === sourceId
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

interface UpscaleSourcesProps {
  sources: ToolAvailabilityEntry[]
  selectedKey: string | null
  onSelect: (value: string) => void
}

/**
 * Source radios for built-in and custom upscalers.
 */
export function UpscaleSources(props: UpscaleSourcesProps) {
  const { sources, selectedKey } = props

  if (sources.length === 0) {
    return <p className="px-2 pb-1 text-xxs text-fg-3">No upscaler is available.</p>
  }

  return (
    <div role="radiogroup" aria-label="Upscale source" className="space-y-1">
      {sources.map((source) => {
        return (
          <CheckItem
            key={upscaleSourceKey(source)}
            value={upscaleSourceKey(source)}
            label={sourceLabel(source)}
            detail={source.title}
            isChecked={upscaleSourceKey(source) === selectedKey}
            onSelect={props.onSelect}
          />
        )
      })}
    </div>
  )
}
