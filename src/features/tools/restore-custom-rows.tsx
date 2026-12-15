'use client'

import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { PanelSourceRow } from './panel-source-row'
import { PanelToolOptions } from './panel-tool-options'
import type { ToolOptionValue } from './panels/tool-options'
import { ToolGroupHeader } from './tool-group-header'
import { toolSourceKey, toolSourceKeyOrNull } from './tool-sources'

interface RestoreCustomRowsProps {
  sources: ToolAvailabilityEntry[]
  isLoading: boolean
  selectedSource: ToolAvailabilityEntry | null
  onSelect: (source: ToolAvailabilityEntry) => void
  extraOptions: UpaiToolOption[]
  optionValues: Record<string, ToolOptionValue>
  onOptionChange: (name: string, value: ToolOptionValue) => void
}

/**
 * Custom Restore engines as one row per model, then their extra options.
 */
export function RestoreCustomRows(props: RestoreCustomRowsProps) {
  if (props.sources.length === 0 && !props.isLoading) {
    return null
  }

  const selectedKey = toolSourceKeyOrNull(props.selectedSource)

  return (
    <div data-restore-custom className="space-y-2">
      <div role="radiogroup" aria-label="Restore engines" className="space-y-1">
        {props.isLoading && <p className="px-2 text-xs text-fg-3">Loading models</p>}

        {props.sources.length > 0 && <ToolGroupHeader label="ComfyUI" />}

        {props.sources.map((source) => {
          return (
            <PanelSourceRow
              key={toolSourceKey(source)}
              source={source}
              title={`ComfyUI · ${source.restore?.label ?? source.title}`}
              description={source.restore?.description ?? null}
              isSelected={selectedKey === toolSourceKey(source)}
              onSelect={props.onSelect}
            />
          )
        })}
      </div>

      <PanelToolOptions
        options={props.extraOptions}
        values={props.optionValues}
        onChange={props.onOptionChange}
      />
    </div>
  )
}
