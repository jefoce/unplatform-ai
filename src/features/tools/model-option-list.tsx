'use client'

import { isEmpty } from 'lodash-es'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { ModelOption } from './model-option'
import { ToolGroupHeader } from './tool-group-header'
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
      {!isEmpty(builtin) && <ToolGroupHeader label="Built in" />}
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
      {!isEmpty(custom) && <ToolGroupHeader label="ComfyUI" />}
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
