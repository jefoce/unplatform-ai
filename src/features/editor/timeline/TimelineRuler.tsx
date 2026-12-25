'use client'

import { useRef } from 'react'
import { isNil, noop, range } from 'lodash-es'

import { projectDurationSec } from '@/core/editor/timeline-math'
import type { EditorProject } from '@/core/editor/types'

import { seekTo } from '../playback-store'
import { timecode } from '../timecode'
import { type GestureMove, useGesture } from '../use-gesture'
import { MemoryBar } from './MemoryBar'
import { RULER_HEIGHT, useTimelineView } from './timeline-view'
import { TrackAdder } from './TrackAdder'

interface TimelineRulerProps {
  project: EditorProject
}

/** Label distances in seconds. The first one with enough room wins. */
const STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120]
const LABEL_ROOM_PX = 72
const TAIL_SEC = 20

/** Time scale. Press or drag to move the playhead. */
export function TimelineRuler(props: TimelineRulerProps) {
  const { project } = props
  const areaRef = useRef<HTMLDivElement>(null)

  const zoom = useTimelineView((state) => {
    return state.zoom
  })

  const step =
    STEPS.find((entry) => {
      return entry * zoom >= LABEL_ROOM_PX
    }) ?? 120

  const seekToPointer = (clientX: number) => {
    const left = areaRef.current?.getBoundingClientRect().left

    if (!isNil(left)) {
      const frame = Math.round(((clientX - left) / zoom) * project.fps)

      seekTo(frame / project.fps)
    }
  }

  const handleMove = (move: GestureMove) => {
    seekToPointer(move.event.clientX)
  }

  // The playhead is not part of the project, so there is nothing to store or undo.
  const startScrub = useGesture({ onMove: handleMove, onEnd: noop, onCancel: noop })

  const handlePointerDown = (event: React.PointerEvent<HTMLElement>) => {
    seekToPointer(event.clientX)
    startScrub(event)
  }

  return (
    <div
      className="sticky top-0 z-10 flex border-b border-line bg-surface-2"
      style={{ height: RULER_HEIGHT }}
    >
      <TrackAdder project={project} />
      <div
        ref={areaRef}
        data-editor-ruler
        onPointerDown={handlePointerDown}
        className="relative flex-1 cursor-ew-resize touch-none"
      >
        {range(0, projectDurationSec(project) + TAIL_SEC, step).map((second) => {
          return (
            <span
              key={second}
              className="absolute inset-y-0 border-l border-line-strong pt-0.5 pl-1 text-xxs text-fg-3 tabular-nums"
              style={{ left: second * zoom }}
            >
              {timecode(second, project.fps)}
            </span>
          )
        })}
        <MemoryBar fps={project.fps} zoom={zoom} />
      </div>
    </div>
  )
}
