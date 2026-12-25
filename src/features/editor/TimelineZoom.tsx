'use client'

import { ZoomIn, ZoomOut } from 'lucide-react'

import { Slider } from '@/ui/Slider'

import { TOOL_GROUP_CLASSES } from './editor-classes'
import { useTimelineView, ZOOM_MAX, ZOOM_MIN } from './timeline/timeline-view'
import { ToolButton } from './ToolButton'

const STEP = 1.5

function handleZoomOut(): void {
  useTimelineView.getState().zoomBy(1 / STEP)
}

function handleZoomIn(): void {
  useTimelineView.getState().zoomBy(STEP)
}

/** The slider moves in doublings, so every part of it feels the same. */
function handleZoom(value: number): void {
  useTimelineView.getState().setZoom(2 ** value)
}

/** Scale of the timeline. */
export function TimelineZoom() {
  const zoom = useTimelineView((state) => {
    return state.zoom
  })

  return (
    <div className={TOOL_GROUP_CLASSES}>
      <ToolButton label="Zoom out" icon={ZoomOut} onClick={handleZoomOut} />
      <Slider
        className="w-24 @max-3xl:w-14"
        size="sm"
        ariaLabel="Timeline zoom"
        min={Math.log2(ZOOM_MIN)}
        max={Math.log2(ZOOM_MAX)}
        step={0.05}
        value={Math.log2(zoom)}
        onValueChange={handleZoom}
      />
      <ToolButton label="Zoom in" icon={ZoomIn} onClick={handleZoomIn} />
    </div>
  )
}
