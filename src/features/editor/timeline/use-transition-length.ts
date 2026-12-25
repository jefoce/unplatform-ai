'use client'

import { isNil } from 'lodash-es'

import { findClip, transitionFrames } from '@/core/editor/timeline-math'
import { setTransition } from '@/core/editor/transition-edits'
import { useBoolean } from '@/lib/use-boolean'

import { useEditorStore } from '../editor-store'
import { useGesture } from '../use-gesture'

/** `clipId` is the clip that comes in. */
interface TransitionLengthParams {
  clipId: string

  /** Pixels of one frame. */
  perFrame: number
}

/** Drags the end of a transition. One drag is one undo step. */
export function useTransitionLength(params: TransitionLengthParams) {
  const { clipId, perFrame } = params
  const dragging = useBoolean()
  const { drag, commit, cancelDrag, select } = useEditorStore.getState()

  const handlePointerDown = useGesture({
    onStart: () => {
      select(clipId)
      dragging.on()
    },
    onMove: ({ dx }) => {
      drag((project) => {
        const origin = findClip(project, clipId)

        if (isNil(origin)) {
          return project
        }

        const frames = Math.max(1, transitionFrames(project, origin) + Math.round(dx / perFrame))

        return setTransition({ project, clipId, kind: origin.transition, frames })
      })
    },
    onEnd: () => {
      dragging.off()
      commit()
    },
    onCancel: () => {
      dragging.off()
      cancelDrag()
    },
  })

  return { handlePointerDown, isDragging: dragging.value }
}
