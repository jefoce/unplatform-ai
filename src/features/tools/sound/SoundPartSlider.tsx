'use client'

import { MIX_VOLUME_MAX } from '@/core/sound-mix/mix'
import { SliderRow } from '@/ui/SliderRow'

interface SoundPartSliderProps {
  index: number
  label: string

  /** 1 leaves the part as loud as it is. */
  value: number
  onChange: (index: number, value: number) => void
}

function percentText(percent: number): string {
  return `${percent}%`
}

/** Volume of one part, in percent like every other slider. */
export function SoundPartSlider(props: SoundPartSliderProps) {
  const { index, label, value } = props

  const handleChange = (percent: number) => {
    props.onChange(index, percent / 100)
  }

  return (
    <div data-sound-part={label}>
      <SliderRow
        label={label}
        value={Math.round(value * 100)}
        min={0}
        max={MIX_VOLUME_MAX * 100}
        step={5}
        defaultValue={100}
        format={percentText}
        onChange={handleChange}
      />
    </div>
  )
}
