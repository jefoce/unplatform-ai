'use client'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { ModelOption } from './model-option'
import { toolSourceKey } from './tool-sources'

interface ModelOptionListProps {
  label: string
  sources: ToolAvailabilityEntry[]
  activeKey: string | null
  onSelect: (value: string) => void
  onDownload: (modelId: string) => void
}

function isBuiltin(source: ToolAvailabilityEntry): boolean {
  return source.engine === 'builtin'
}

function isCustom(source: ToolAvailabilityEntry): boolean {
  return source.engine === 'custom'
}

/**
 * Built-in tier rows, then custom engines under the ComfyUI header.
 */
export function ModelOptionList(props: ModelOptionListProps) {
  const builtin = props.sources.filter(isBuiltin)
  const custom = props.sources.filter(isCustom)

  return (
    <div role="radiogroup" aria-label={props.label} className="space-y-1">
      {builtin.length > 0 && <p className="px-2 pt-1 text-xxs font-medium text-fg-3">Built in</p>}
      {builtin.map((source) => {
        return (
          <ModelOption
            key={toolSourceKey(source)}
            source={source}
            isSelected={toolSourceKey(source) === props.activeKey}
            onSelect={props.onSelect}
            onDownload={props.onDownload}
          />
        )
      })}
      {custom.length > 0 && <p className="px-2 pt-1 text-xxs font-medium text-fg-3">ComfyUI</p>}
      {custom.map((source) => {
        return (
          <ModelOption
            key={toolSourceKey(source)}
            source={source}
            isSelected={toolSourceKey(source) === props.activeKey}
            onSelect={props.onSelect}
            onDownload={props.onDownload}
          />
        )
      })}
    </div>
  )
}
