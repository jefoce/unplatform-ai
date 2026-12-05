'use client'

import type { UpaiToolOption } from '@/core/protocol/upai-tools'

import { PanelToolOption } from './panel-tool-option'
import type { ToolOptionValue } from './panels/tool-options'

interface PanelToolOptionsProps {
  options: UpaiToolOption[]
  values: Record<string, ToolOptionValue>
  onChange: (name: string, value: ToolOptionValue) => void
}

/**
 * Generic controls for protocol options a panel has no native row for.
 */
export function PanelToolOptions(props: PanelToolOptionsProps) {
  if (props.options.length === 0) {
    return null
  }

  return (
    <div data-tool-options className="space-y-3">
      {props.options.map((option) => {
        return (
          <PanelToolOption
            key={option.name}
            option={option}
            value={props.values[option.name] ?? null}
            onChange={props.onChange}
          />
        )
      })}
    </div>
  )
}
