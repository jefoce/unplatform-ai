'use client'

import { MASK_BRUSH_MAX_RADIUS_PX, MASK_BRUSH_MIN_RADIUS_PX } from '@/core/constants'
import { Slider } from '@/ui/Slider'

import { useMaskBrushPreviewStore } from './mask-brush-preview-store'

interface MaskBrushControlsProps {
  radius: number
  hardness: number
  onRadiusChange: (radius: number) => void
  onHardnessChange: (hardness: number) => void
}

/**
 * Size and feather rows with the preview footprint on hover and press.
 */
export function MaskBrushControls(props: MaskBrushControlsProps) {
  const { radius, hardness } = props

  const setHovering = useMaskBrushPreviewStore((state) => {
    return state.setHovering
  })

  const setPressed = useMaskBrushPreviewStore((state) => {
    return state.setPressed
  })

  const handleHardnessChange = (value: number) => {
    props.onHardnessChange(value / 100)
  }

  const handleHover = () => {
    setHovering(true)
  }

  const handleLeave = () => {
    setHovering(false)
    setPressed(false)
  }

  const handlePress = () => {
    setPressed(true)
  }

  const handleRelease = () => {
    setPressed(false)
  }

  return (
    <>
      <div
        onPointerEnter={handleHover}
        onPointerLeave={handleLeave}
        onPointerDown={handlePress}
        onPointerUp={handleRelease}
        className="flex h-5 items-center gap-2"
      >
        <span className="w-8 text-xxs text-fg-3">Size</span>
        <Slider
          value={radius}
          min={MASK_BRUSH_MIN_RADIUS_PX}
          max={MASK_BRUSH_MAX_RADIUS_PX}
          step={1}
          className="w-28"
          ariaLabel="Brush size"
          onValueChange={props.onRadiusChange}
        />
        <span className="w-9 text-right text-xxs text-fg-3 tabular-nums">{radius}px</span>
      </div>

      <div
        onPointerEnter={handleHover}
        onPointerLeave={handleLeave}
        onPointerDown={handlePress}
        onPointerUp={handleRelease}
        className="flex h-5 items-center gap-2"
      >
        <span className="w-8 text-xxs text-fg-3">Feather</span>
        <Slider
          value={Math.round(hardness * 100)}
          min={0}
          max={100}
          step={1}
          className="w-28"
          ariaLabel="Brush hardness"
          onValueChange={handleHardnessChange}
        />
        <span className="w-9 text-right text-xxs text-fg-3 tabular-nums">
          {Math.round(hardness * 100)}%
        </span>
      </div>
    </>
  )
}
