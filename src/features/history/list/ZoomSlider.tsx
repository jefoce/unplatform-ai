'use client'

import { Minimize2 } from 'lucide-react'

import { ZOOM_DEFAULT, ZOOM_STEPS } from '@/core/constants'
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
    <div className="flex h-9 items-center gap-1.5 rounded-control glass-control px-2">
      <button
        type="button"
        aria-label="Reset zoom"
        onClick={handleReset}
        className="inline-flex size-6 items-center justify-center rounded-md text-fg-2 transition hover:text-fg"
      >
        <Minimize2 size={14} aria-hidden />
      </button>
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
