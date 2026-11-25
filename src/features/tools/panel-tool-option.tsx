'use client'

import type { UpaiToolOption } from '@/core/protocol/upai-tools'
import { Slider } from '@/ui/Slider'

import { PanelToolChoice } from './panel-tool-choice'
import type { ToolOptionValue } from './panels/tool-options'

interface PanelToolOptionProps {
  option: UpaiToolOption
  value: ToolOptionValue | null
  onChange: (name: string, value: ToolOptionValue) => void
}

function labelOf(option: UpaiToolOption): string {
  return option.label ?? option.name
}

/**
 * Generic slider or choice list for one protocol tool option.
 */
export function PanelToolOption(props: PanelToolOptionProps) {
  const { option, value } = props
  const label = labelOf(option)

  const handleChoice = (next: string) => {
    props.onChange(option.name, next)
  }

  if (option.kind === 'choice') {
    return (
      <div role="radiogroup" aria-label={label} className="space-y-1">
        <span className="text-xs font-medium text-fg">{label}</span>
        {(option.choices ?? []).map((choice) => {
          return (
            <PanelToolChoice
              key={choice}
              label={choice}
              value={choice}
              isSelected={String(value) === choice}
              onSelect={handleChoice}
            />
          )
        })}
      </div>
    )
  }

  const min = option.min ?? 0
  const max = option.max ?? 100
  const step = option.step ?? 1
  const fallback = typeof option.default === 'number' ? option.default : min
  const current = typeof value === 'number' ? value : fallback

  const handleNumber = (next: number) => {
    props.onChange(option.name, next)
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-fg">{label}</span>
        <span className="text-fg-2 tabular-nums">{current}</span>
      </div>

      <Slider
        value={current}
        min={min}
        max={max}
        step={step}
        ariaLabel={label}
        onValueChange={handleNumber}
      />
    </div>
  )
}
