'use client'

import { useRef } from 'react'
import { noop } from 'lodash-es'

import { type GestureMove, useGesture } from '../use-gesture'
import { useTimelineView } from './timeline-view'

/** Upper edge of the timeline. Drag it to give the tracks or the player more room. */
export function TimelineResizer() {
  const startHeight = useRef(0)

  const height = useTimelineView((state) => {
    return state.height
  })

  const { setHeight } = useTimelineView.getState()

  const handleMove = (move: GestureMove) => {
    setHeight(startHeight.current - move.dy)
  }

  const startResize = useGesture({ onMove: handleMove, onEnd: noop, onCancel: noop })

  const handlePointerDown = (event: React.PointerEvent<HTMLElement>) => {
    startHeight.current = height
    startResize(event)
  }

  return (
    <div
      data-timeline-resizer
      onPointerDown={handlePointerDown}
      className="absolute inset-x-0 top-0 z-40 h-1.5 cursor-ns-resize touch-none hover:bg-hover-strong"
    />
  )
}
