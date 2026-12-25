'use client'

import { MIX_VOLUME_MAX } from '@/core/sound-mix/mix'
import { Slider } from '@/ui/Slider'

interface SoundPartSliderProps {
  index: number
  label: string
  value: number
  onChange: (index: number, value: number) => void
}

/** Volume of one part on one line. */
export function SoundPartSlider(props: SoundPartSliderProps) {
  const { index, label, value } = props

  const handleChange = (next: number) => {
    props.onChange(index, next)
  }

  return (
    <div data-sound-part={label} className="flex h-7 items-center gap-2">
      <span className="w-14 shrink-0 truncate text-xs text-fg-3">{label}</span>
      <Slider
        size="sm"
        ariaLabel={label}
        min={0}
        max={MIX_VOLUME_MAX}
        step={0.05}
        value={value}
        onValueChange={handleChange}
      />
      <span className="w-10 shrink-0 text-right text-xs text-fg-2 tabular-nums">
        {Math.round(value * 100)}%
      </span>
    </div>
  )
}
