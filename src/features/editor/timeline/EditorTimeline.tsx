'use client'

import { type UIEvent, useEffect, useRef } from 'react'
import { isEmpty, isNil } from 'lodash-es'
import { useShallow } from 'zustand/react/shallow'

import { projectDurationSec } from '@/core/editor/timeline-math'
import { tracksOf } from '@/core/editor/track-edits'
import type { EditorProject } from '@/core/editor/types'
import { cn } from '@/lib/cn'

import { EDITOR_PANEL_CLASSES } from '../editor-classes'
import { Playhead } from './Playhead'
import { SnapGuide } from './SnapGuide'
import { HEAD_WIDTH, SCROLL_VARIABLE, useTimelineView } from './timeline-view'
import { TimelineClips } from './TimelineClips'
import { TimelineResizer } from './TimelineResizer'
import { TimelineRow } from './TimelineRow'
import { TimelineRuler } from './TimelineRuler'

interface EditorTimelineProps {
  project: EditorProject
}

/** Free room after the last clip, so there is always space to drop something. */
const TAIL_SEC = 20

/** Lines over the tracks read this, so scrolling needs no new render. */
function handleScroll(event: UIEvent<HTMLElement>): void {
  const { style, scrollLeft } = event.currentTarget

  style.setProperty(SCROLL_VARIABLE, String(scrollLeft))
}

/** Tracks from top to bottom with one shared ruler, playhead and scroll. */
export function EditorTimeline(props: EditorTimelineProps) {
  const { project } = props
  const scrollRef = useRef<HTMLDivElement>(null)

  const { zoom, height } = useTimelineView(
    useShallow((state) => {
      return { zoom: state.zoom, height: state.height }
    }),
  )

  const { zoomBy } = useTimelineView.getState()
  const width = (projectDurationSec(project) + TAIL_SEC) * zoom

  const rows = [...tracksOf(project, 'video').toReversed(), ...tracksOf(project, 'audio')]

  // React adds wheel listeners as passive, so zoom needs its own one to stop the page zoom.
  useEffect(() => {
    const scroller = scrollRef.current

    if (isNil(scroller)) {
      return
    }

    const handleWheel = (event: WheelEvent): void => {
      if (!event.ctrlKey && !event.metaKey) {
        return
      }

      event.preventDefault()
      zoomBy(Math.exp(-event.deltaY * 0.01))
    }

    scroller.addEventListener('wheel', handleWheel, { passive: false })

    return () => {
      scroller.removeEventListener('wheel', handleWheel)
    }
  }, [zoomBy])

  return (
    <div
      data-editor-timeline
      className={cn(EDITOR_PANEL_CLASSES, 'relative shrink-0')}
      style={{ height }}
    >
      <TimelineResizer />
      <div ref={scrollRef} onScroll={handleScroll} className="size-full overflow-auto">
        <div className="relative" style={{ width: width + HEAD_WIDTH, minWidth: '100%' }}>
          <TimelineRuler project={project} />
          {rows.map((track) => {
            return <TimelineRow key={track.id} project={project} track={track} />
          })}
          <TimelineClips project={project} rows={rows} />
          <SnapGuide fps={project.fps} />
          <Playhead />
        </div>
      </div>
      {isEmpty(project.clips) && (
        <p className="pointer-events-none absolute inset-x-0 bottom-6 text-center text-xs text-fg-3">
          Pick media on the right, or drag it onto a track
        </p>
      )}
    </div>
  )
}
