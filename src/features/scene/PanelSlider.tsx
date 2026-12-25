'use client'

import { Slider } from '@/ui/Slider'

interface PanelSliderProps {
  label: string
  value: number
  min: number
  max: number
  step?: number
  text: string
  onChange: (value: number) => void
}

/** One setting per row, with aligned labels and values. */
export function PanelSlider(props: PanelSliderProps) {
  const { label, value, min, max, step, text } = props

  return (
    <div className="flex h-8 items-center gap-3">
      <span className="w-28 shrink-0 truncate text-xs text-fg-3">{label}</span>
      <Slider
        ariaLabel={label}
        className="min-w-0 flex-1"
        size="sm"
        min={min}
        max={max}
        step={step}
        value={value}
        onValueChange={props.onChange}
      />
      <span className="w-12 shrink-0 text-right text-xs text-fg-2 tabular-nums">{text}</span>
    </div>
  )
}
