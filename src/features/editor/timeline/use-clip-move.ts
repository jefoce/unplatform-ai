'use client'

import { useRef } from 'react'
import { isNil } from 'lodash-es'

import { moveClip } from '@/core/editor/edits'
import { moveGroup } from '@/core/editor/group-edits'
import { findClip } from '@/core/editor/timeline-math'
import type { EditorClip } from '@/core/editor/types'
import { useBoolean } from '@/lib/use-boolean'

import { selectedIds, useEditorStore } from '../editor-store'
import { type GestureMove, useGesture } from '../use-gesture'
import { snapDragged } from './snap-dragged'
import { useTimelineView } from './timeline-view'

function trackUnder(event: PointerEvent): string | null {
  for (const element of document.elementsFromPoint(event.clientX, event.clientY)) {
    const row = element.closest<HTMLElement>('[data-track-id]')

    if (!isNil(row)) {
      return row.dataset.trackId ?? null
    }
  }

  return null
}

type Modifiers = Pick<React.MouseEvent, 'shiftKey' | 'metaKey' | 'ctrlKey'>

function hasModifier(event: Modifiers): boolean {
  return event.shiftKey || event.metaKey || event.ctrlKey
}

/** Drags a clip along its track or onto another one of the same kind. */
export function useClipMove(clip: EditorClip) {
  const moving = useBoolean()
  const hasMoved = useRef(false)

  const zoom = useTimelineView((state) => {
    return state.zoom
  })

  const { drag, commit, cancelDrag, setGuide, select, toggle } = useEditorStore.getState()

  const move = (gesture: GestureMove): void => {
    const { dx, event } = gesture
    const trackId = trackUnder(event)
    const ids = selectedIds()

    drag((project) => {
      const origin = findClip(project, clip.id)

      if (isNil(origin)) {
        return project
      }

      const pixelsPerFrame = zoom / project.fps
      const wanted = Math.max(0, origin.startFrame + dx / pixelsPerFrame)

      const snap = snapDragged(project, {
        clipIds: ids,
        edges: [wanted, wanted + origin.durationFrames],
        pixelsPerFrame,
      })

      setGuide(snap.guide)

      if (ids.length > 1) {
        return moveGroup({ project, ids, frames: wanted + snap.offset - origin.startFrame })
      }

      return moveClip({
        project,
        clipId: clip.id,
        trackId: trackId ?? origin.trackId,
        startFrame: Math.round(wanted + snap.offset),
      })
    })
  }

  const startMove = useGesture({
    onStart: () => {
      hasMoved.current = true
      moving.on()
    },
    onMove: move,
    onEnd: () => {
      moving.off()
      commit()
    },
    onCancel: () => {
      moving.off()
      cancelDrag()
    },
  })

  const handlePointerDown = (event: React.PointerEvent<HTMLElement>) => {
    hasMoved.current = false

    if (hasModifier(event)) {
      event.stopPropagation()
      toggle(clip.id)

      return
    }

    // A press on one of several picked clips may start a drag of all of them.
    if (!selectedIds().includes(clip.id)) {
      select(clip.id)
    }

    startMove(event)
  }

  /** A plain click on one of several picked clips picks only that one. */
  const handleClick = (event: React.MouseEvent<HTMLElement>) => {
    if (!hasMoved.current && !hasModifier(event) && selectedIds().length > 1) {
      select(clip.id)
    }
  }

  return { handlePointerDown, handleClick, isMoving: moving.value }
}
