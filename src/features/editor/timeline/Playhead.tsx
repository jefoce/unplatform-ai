'use client'

import { usePlaybackStore } from '../playback-store'
import { HEAD_WIDTH, shownRightOfHeads, useTimelineView } from './timeline-view'

/** Line across every track at the current time. Its handle stays on the ruler while tracks scroll. */
export function Playhead() {
  const timeSec = usePlaybackStore((state) => {
    return state.timeSec
  })

  const zoom = useTimelineView((state) => {
    return state.zoom
  })

  const left = timeSec * zoom

  return (
    <div
      data-playhead
      className="pointer-events-none absolute inset-y-0 left-0 z-20 w-px bg-fg will-change-transform"
      style={{
        transform: `translateX(${HEAD_WIDTH + left}px)`,
        opacity: shownRightOfHeads(left),
      }}
    >
      <span className="sticky top-1.5 block size-3 -translate-x-1/2 rounded-full bg-fg" />
    </div>
  )
}
