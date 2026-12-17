'use client'

import { Minimize2 } from 'lucide-react'

import { ZOOM_DEFAULT, ZOOM_STEPS } from '@/core/constants'
import { CONTROL_HEIGHT_CLASSES } from '@/ui/control-size'
import { IconButton } from '@/ui/IconButton'
import { Slider } from '@/ui/Slider'

interface ZoomSliderProps {
  zoom: number
  onZoomChange: (zoom: number) => void
}

/** Six-step zoom for list height and the grid or masonry column count. */
export function ZoomSlider(props: ZoomSliderProps) {
  const { zoom } = props

  const handleReset = () => {
    props.onZoomChange(ZOOM_DEFAULT)
  }

  return (
    <div
      className={`flex items-center gap-1.5 rounded-control glass-control px-2 ${CONTROL_HEIGHT_CLASSES.md}`}
    >
      <IconButton label="Reset zoom" onClick={handleReset}>
        <Minimize2 size={14} aria-hidden />
      </IconButton>
      <Slider
        ariaLabel="Zoom"
        min={0}
        max={ZOOM_STEPS - 1}
        step={1}
        value={zoom}
        onValueChange={props.onZoomChange}
        name="zoom"
        tone="glass"
        className="w-32"
      />
    </div>
  )
}
