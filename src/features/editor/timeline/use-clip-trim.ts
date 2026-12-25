'use client'

import { isNil } from 'lodash-es'

import { type ClipEdge, trimClip } from '@/core/editor/edits'
import { clipEndFrame, findClip } from '@/core/editor/timeline-math'

import { useEditorStore } from '../editor-store'
import { useGesture } from '../use-gesture'
import { snapDragged } from './snap-dragged'
import { useTimelineView } from './timeline-view'

/** Drags one edge of a clip. */
export function useClipTrim(clipId: string, edge: ClipEdge) {
  const zoom = useTimelineView((state) => {
    return state.zoom
  })

  const { drag, commit, cancelDrag, setGuide, select } = useEditorStore.getState()

  return useGesture({
    onStart: () => {
      select(clipId)
    },
    onMove: ({ dx }) => {
      drag((project) => {
        const pixelsPerFrame = zoom / project.fps
        const origin = findClip(project, clipId)

        if (isNil(origin)) {
          return project
        }

        const from = { start: origin.startFrame, end: clipEndFrame(origin) }[edge]
        const wanted = from + dx / pixelsPerFrame
        const snap = snapDragged(project, { clipIds: [clipId], edges: [wanted], pixelsPerFrame })

        setGuide(snap.guide)

        return trimClip({ project, clipId, edge, frame: wanted + snap.offset })
      })
    },
    onEnd: commit,
    onCancel: cancelDrag,
  })
}
