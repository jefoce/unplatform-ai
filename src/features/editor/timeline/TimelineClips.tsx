'use client'

import { clipsInOrder } from '@/core/editor/timeline-math'
import type { EditorProject, EditorTrack } from '@/core/editor/types'

import { HEAD_WIDTH, rowTops, RULER_HEIGHT } from './timeline-view'
import { TimelineClip } from './TimelineClip'

interface TimelineClipsProps {
  project: EditorProject

  /** Tracks from top to bottom, as they are shown. */
  rows: EditorTrack[]
}

/**
 * All clips in one layer over the rows. A clip keeps its element when it changes the track,
 * so a drag goes on across rows.
 */
export function TimelineClips(props: TimelineClipsProps) {
  const { project, rows } = props
  const tops = rowTops(rows)

  return (
    <div
      className="pointer-events-none absolute right-0 isolate"
      style={{ left: HEAD_WIDTH, top: RULER_HEIGHT }}
    >
      {clipsInOrder(project).map((clip) => {
        return (
          <TimelineClip
            key={clip.id}
            project={project}
            clip={clip}
            rowTop={tops.get(clip.trackId) ?? 0}
          />
        )
      })}
    </div>
  )
}
