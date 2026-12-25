'use client'

import type { EditorClip } from '@/core/editor/types'
import { cn } from '@/lib/cn'

import { changeSelected } from '../editor-commands'
import { useEditorStore } from '../editor-store'
import { type GestureMove, useGesture } from '../use-gesture'

interface FadeHandleProps {
  clip: EditorClip
  side: 'in' | 'out'
  left: number
  perFrame: number
}

/** Longest fade that still leaves room for the other one. */
function limitFade(frames: number, room: number): number {
  return Math.round(Math.min(Math.max(0, frames), room))
}

/** Drag it inwards for a longer fade. */
export function FadeHandle(props: FadeHandleProps) {
  const { side, left, perFrame } = props
  const offset = side === 'in' ? 'ml-2' : '-ml-5'
  const { commit, cancelDrag } = useEditorStore.getState()

  const handleMove = (move: GestureMove) => {
    const frames = move.dx / perFrame

    changeSelected((clip) => {
      const { durationFrames, fadeInFrames, fadeOutFrames } = clip

      if (side === 'in') {
        const room = durationFrames - fadeOutFrames

        return { ...clip, fadeInFrames: limitFade(fadeInFrames + frames, room) }
      }

      const room = durationFrames - fadeInFrames

      return { ...clip, fadeOutFrames: limitFade(fadeOutFrames - frames, room) }
    })
  }

  const handlePointerDown = useGesture({
    onMove: handleMove,
    onEnd: commit,
    onCancel: cancelDrag,
  })

  return (
    <span
      data-fade={side}
      onPointerDown={handlePointerDown}
      className={cn(
        'absolute top-0 z-20 size-3 cursor-ew-resize touch-none rounded-full border-2 border-accent bg-fg',
        offset,
      )}
      style={{ left }}
    />
  )
}
