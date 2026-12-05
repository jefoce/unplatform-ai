'use client'

import { Maximize2, Minus, Plus } from 'lucide-react'

import { cn } from '@/lib/cn'

import { CONTROL_HEIGHT_CLASSES, type ControlSize } from './control-size'
import { IconButton } from './IconButton'

interface ZoomControlsProps {
  percent: string
  onZoomIn: () => void
  onZoomOut: () => void
  onFit: () => void
  size?: ControlSize
}

const CONTROLS_CLASSES =
  'pointer-events-none absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full glass px-2 py-0.5 text-fg opacity-0 linux:bg-solid-overlay transition-opacity group-hover/zoom:pointer-events-auto group-hover/zoom:opacity-100 has-focus-visible:pointer-events-auto has-focus-visible:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100'

/**
 * Zoom buttons and the current percentage for a zoom layer.
 */
export function ZoomControls(props: ZoomControlsProps) {
  const { size = 'sm' } = props

  return (
    <div className={CONTROLS_CLASSES}>
      <IconButton label="Zoom out" size={size} className="rounded-full" onClick={props.onZoomOut}>
        <Minus size={16} aria-hidden />
      </IconButton>

      <button
        type="button"
        aria-live="polite"
        onClick={props.onFit}
        className={cn(
          'inline-flex items-center justify-center rounded-full px-2 text-xs font-semibold text-fg tabular-nums transition hover:bg-hover-strong focus-visible:bg-hover-strong',
          CONTROL_HEIGHT_CLASSES[size],
        )}
      >
        {props.percent}
      </button>

      <IconButton label="Zoom in" size={size} className="rounded-full" onClick={props.onZoomIn}>
        <Plus size={16} aria-hidden />
      </IconButton>

      <IconButton label="Fit to screen" size={size} className="rounded-full" onClick={props.onFit}>
        <Maximize2 size={16} aria-hidden />
      </IconButton>
    </div>
  )
}
