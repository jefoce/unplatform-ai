'use client'

import { usePlaybackStore } from '../playback-store'
import { HEAD_WIDTH, useTimelineView } from './timeline-view'

/** Line across every track at the current time. */
export function Playhead() {
  const timeSec = usePlaybackStore((state) => {
    return state.timeSec
  })

  const zoom = useTimelineView((state) => {
    return state.zoom
  })

  return (
    <div
      data-playhead
      className="pointer-events-none absolute inset-y-0 left-0 z-20 w-px bg-fg will-change-transform"
      style={{ transform: `translateX(${HEAD_WIDTH + timeSec * zoom}px)` }}
    >
      <span className="absolute top-1 left-1/2 size-3 -translate-x-1/2 rotate-45 rounded-xs bg-fg" />
    </div>
  )
}
