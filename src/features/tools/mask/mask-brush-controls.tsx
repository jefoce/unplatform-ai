'use client'

import { Circle, Droplets } from 'lucide-react'

import { MASK_BRUSH_MAX_RADIUS_PX, MASK_BRUSH_MIN_RADIUS_PX } from '@/core/constants'
import { Slider } from '@/ui/Slider'

interface MaskBrushControlsProps {
  radius: number
  hardness: number
  onRadiusChange: (radius: number) => void
  onHardnessChange: (hardness: number) => void
}

export function MaskBrushControls(props: MaskBrushControlsProps) {
  const { radius, hardness } = props

  const handleHardnessChange = (value: number) => {
    props.onHardnessChange(value / 100)
  }

  return (
    <>
      <div className="flex min-w-36 items-center gap-2 px-1">
        <Circle size={14} aria-hidden className="shrink-0 text-fg-3" />
        <Slider
          value={radius}
          min={MASK_BRUSH_MIN_RADIUS_PX}
          max={MASK_BRUSH_MAX_RADIUS_PX}
          step={1}
          ariaLabel="Brush size"
          onValueChange={props.onRadiusChange}
        />
        <span className="w-8 text-right text-xxs text-fg-3 tabular-nums">{radius}px</span>
      </div>

      <div className="flex min-w-28 items-center gap-2 px-1">
        <Droplets size={14} aria-hidden className="shrink-0 text-fg-3" />
        <Slider
          value={Math.round(hardness * 100)}
          min={0}
          max={100}
          step={1}
          ariaLabel="Brush hardness"
          onValueChange={handleHardnessChange}
        />
        <span className="w-8 text-right text-xxs text-fg-3 tabular-nums">
          {Math.round(hardness * 100)}%
        </span>
      </div>
    </>
  )
}
