'use client'

import { Slider } from '@/ui/Slider'

interface ToolSliderProps {
  label: string
  value: number

  /** The slider runs from minus to plus this. */
  limit: number
  unit: string
  onChange: (value: number) => void
}

/** Label, short slider and value on one line, as brush size in the mask editor. */
export function ToolSlider(props: ToolSliderProps) {
  const { label, limit, unit } = props
  const value = Math.round(props.value)

  return (
    <div className="flex items-center gap-2">
      <span className="text-xxs text-fg-3">{label}</span>
      <Slider
        ariaLabel={label}
        className="w-16"
        min={-limit}
        max={limit}
        value={value}
        onValueChange={props.onChange}
      />
      <span className="w-8 text-right text-xxs text-fg-3 tabular-nums">
        {value}
        {unit}
      </span>
    </div>
  )
}
