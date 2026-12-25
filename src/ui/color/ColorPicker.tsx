'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { Pipette } from 'lucide-react'

import { hexOfHsv, type Hsv, hsvOf } from '@/core/media/hsv'
import { hasEyeDropper, pickScreenColor } from '@/lib/eye-dropper'

import { IconButton } from '../IconButton'
import { ColorArea } from './ColorArea'
import { HexInput } from './HexInput'
import { HueSlider } from './HueSlider'

/** `value` is a color as `#rrggbb`. */
interface ColorPickerProps {
  value: string
  swatches: readonly string[]
  onChange: (hex: string) => void
}

/** Area, hue, hex and ready colors on the glass of the app. */
export function ColorPicker(props: ColorPickerProps) {
  const { value, swatches } = props

  const [picked, setPicked] = useState(() => {
    return hsvOf(value)
  })

  // Gray has no hue and black no saturation. The last picked ones stay, so a handle never jumps.
  const outside = hsvOf(value)
  const isSame = hexOfHsv(picked) === value
  const color = isSame ? picked : outside

  const handleColor = (next: Hsv) => {
    setPicked(next)
    props.onChange(hexOfHsv(next))
  }

  const handleHue = (hue: number) => {
    handleColor({ ...color, hue })
  }

  const handlePipette = () => {
    void pickScreenColor().then((hex) => {
      if (!isNil(hex)) {
        props.onChange(hex)
      }
    })
  }

  return (
    <div data-color-picker className="flex flex-col gap-3">
      <ColorArea color={color} onChange={handleColor} />
      <HueSlider hue={color.hue} onChange={handleHue} />
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className="size-8 shrink-0 rounded-control border border-line-strong"
          style={{ backgroundColor: value }}
        />
        <HexInput key={value} value={value} onChange={props.onChange} />
        {hasEyeDropper() && (
          <IconButton label="Pick a color from the screen" onClick={handlePipette}>
            <Pipette size={14} aria-hidden />
          </IconButton>
        )}
      </div>
      <div className="flex justify-between">
        {swatches.map((swatch) => {
          const handlePick = () => {
            props.onChange(swatch)
          }

          return (
            <button
              key={swatch}
              type="button"
              aria-label={swatch}
              aria-pressed={swatch === value}
              onClick={handlePick}
              className="size-5 rounded-full border border-line-strong ui-press aria-pressed:ring-2 aria-pressed:ring-fg aria-pressed:ring-offset-2 aria-pressed:ring-offset-surface-2"
              style={{ backgroundColor: swatch }}
            />
          )
        })}
      </div>
    </div>
  )
}
