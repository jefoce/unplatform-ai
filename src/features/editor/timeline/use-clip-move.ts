'use client'

import { useRef, useState } from 'react'
import { clamp, isNil } from 'lodash-es'

import { moveClip } from '@/core/editor/edits'
import { moveGroup } from '@/core/editor/group-edits'
import { findClip } from '@/core/editor/timeline-math'
import type { EditorClip } from '@/core/editor/types'
import { useBoolean } from '@/lib/use-boolean'

import { selectedIds, useEditorStore } from '../editor-store'
import { type GestureMove, useGesture } from '../use-gesture'
import { snapDragged } from './snap-dragged'
import { useTimelineView } from './timeline-view'

/** A clip follows the pointer this far out of its track, about half a row. */
const LIFT_MAX = 28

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

interface UseClipMoveParams {
  clip: EditorClip

  /** Top of the track the clip is on right now. */
  rowTop: number
}

/** Drags a clip along its track or onto another one of the same kind. */
export function useClipMove(params: UseClipMoveParams) {
  const { clip, rowTop } = params
  const moving = useBoolean()
  const hasMoved = useRef(false)
  const pressTop = useRef(0)

  /** Distance to the pointer while it is between two tracks, so the clip never lags behind it. */
  const [pointerTop, setPointerTop] = useState(0)
  const lift = Number(moving.value) * clamp(pointerTop - rowTop, -LIFT_MAX, LIFT_MAX)

  const zoom = useTimelineView((state) => {
    return state.zoom
  })

  const { drag, commit, cancelDrag, setGuide, select, toggle } = useEditorStore.getState()

  const move = (gesture: GestureMove): void => {
    const { dx, dy, event } = gesture
    const trackId = trackUnder(event)
    const ids = selectedIds()
    const isAlone = ids.length === 1
    // Several clips move along their tracks only.
    const offset = isAlone ? dy : 0

    setPointerTop(pressTop.current + offset)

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
    pressTop.current = rowTop
    setPointerTop(rowTop)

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

  return { handlePointerDown, handleClick, isMoving: moving.value, lift }
}
