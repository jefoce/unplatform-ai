'use client'

import { isNil } from 'lodash-es'

import { useEditorStore } from '../editor-store'
import { HEAD_WIDTH, useTimelineView } from './timeline-view'

interface SnapGuideProps {
  fps: number
}

/** Accent line where a dragged edge sticks. */
export function SnapGuide(props: SnapGuideProps) {
  const guideFrame = useEditorStore((state) => {
    return state.guideFrame
  })

  const zoom = useTimelineView((state) => {
    return state.zoom
  })

  if (isNil(guideFrame)) {
    return null
  }

  return (
    <div
      className="pointer-events-none absolute inset-y-0 z-20 w-px bg-accent"
      style={{ left: HEAD_WIDTH + (guideFrame / props.fps) * zoom }}
    />
  )
}
