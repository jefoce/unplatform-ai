'use client'

import { Slider as SliderPrimitive } from 'radix-ui'

import { hexOfHsv } from '@/core/media/hsv'

interface HueSliderProps {
  hue: number
  onChange: (hue: number) => void
}

/** Every hue once around. The last degree is red again, so it stops just before. */
const HUE_MAX = 359

const RAINBOW = [0, 60, 120, 180, 240, 300, 360]
  .map((hue) => {
    return hexOfHsv({ hue: hue % 360, saturation: 1, value: 1 })
  })
  .join(', ')

export function HueSlider(props: HueSliderProps) {
  const { hue } = props

  const handleChange = ([next = 0]: number[]) => {
    props.onChange(next)
  }

  return (
    <SliderPrimitive.Root
      value={[hue]}
      min={0}
      max={HUE_MAX}
      onValueChange={handleChange}
      data-hue-slider
      className="relative flex h-4 w-full touch-none items-center"
    >
      <SliderPrimitive.Track
        className="h-3 w-full cursor-pointer rounded-full"
        style={{ backgroundImage: `linear-gradient(to right, ${RAINBOW})` }}
      />
      <SliderPrimitive.Thumb
        aria-label="Hue"
        className="block size-4 rounded-full border-2 border-fg shadow-float outline-none focus-visible:border-accent"
        style={{ backgroundColor: hexOfHsv({ hue, saturation: 1, value: 1 }) }}
      />
    </SliderPrimitive.Root>
  )
}
