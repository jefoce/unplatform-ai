'use client'

import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import { optionNumber } from '@/core/tools/tool-option-resolve'
import type { ToolOptionValue } from '@/core/tools/tool-option-spec-types'
import { PanelToolOption } from '@/features/tools/panel-tool-option'
import { Chip } from '@/ui/Chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

interface ToolExtraOptionChipProps {
  option: UpaiToolOption
  value: ToolOptionValue | null
  onChange: (name: string, value: ToolOptionValue) => void
}

/**
 * Prompt bar chip for one declared custom engine option.
 */
export function ToolExtraOptionChip(props: ToolExtraOptionChipProps) {
  const label = props.option.label ?? props.option.name

  const shown = String(
    props.value ?? optionNumber(props.option.default) ?? props.option.default ?? '',
  )

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Chip size="bar" aria-label={label}>
          {label}: {shown}
        </Chip>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-3">
        <PanelToolOption option={props.option} value={props.value} onChange={props.onChange} />
      </PopoverContent>
    </Popover>
  )
}
