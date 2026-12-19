'use client'

import { isEmpty } from 'lodash-es'

import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import { type ToolOptionValue } from '@/core/tools/tool-option-spec-types'

import { PanelToolOption } from './panel-tool-option'

interface PanelToolOptionsProps {
  options: UpaiToolOption[]
  values: Record<string, ToolOptionValue>
  onChange: (name: string, value: ToolOptionValue) => void
}

/**
 * Generic controls for protocol options a panel has no native row for.
 */
export function PanelToolOptions(props: PanelToolOptionsProps) {
  if (isEmpty(props.options)) {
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
