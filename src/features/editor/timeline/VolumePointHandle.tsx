'use client'

import { isNil } from 'lodash-es'
import type { MouseEvent } from 'react'

import { MAX_GAIN } from '@/core/editor/types'
import { moveVolumePoint, removeVolumePoint } from '@/core/editor/volume-edits'

import { changeSelected, editSelected } from '../editor-commands'
import { useEditorStore } from '../editor-store'
import { type GestureMove, useGesture } from '../use-gesture'

interface VolumePointHandleProps {
  index: number
  left: number
  top: number
  perFrame: number
  height: number
}

/** One volume point. Drag to move it, double-click to remove it. */
export function VolumePointHandle(props: VolumePointHandleProps) {
  const { index, left, top, perFrame, height } = props
  const { commit, cancelDrag } = useEditorStore.getState()

  const handleMove = (move: GestureMove) => {
    const { dx, dy } = move

    changeSelected((clip) => {
      const point = clip.volumePoints[index]

      if (isNil(point)) {
        return clip
      }

      // The line shows clip volume times point, so the drag is scaled back.
      const step = ((dy / height) * MAX_GAIN) / Math.max(clip.volume, 0.05)

      return moveVolumePoint(clip, {
        index,
        frame: point.frame + dx / perFrame,
        gain: point.gain - step,
      })
    })
  }

  const handlePointerDown = useGesture({
    onMove: handleMove,
    onEnd: commit,
    onCancel: cancelDrag,
  })

  const handleDoubleClick = (event: MouseEvent<HTMLElement>) => {
    event.stopPropagation()

    editSelected((clip) => {
      return removeVolumePoint(clip, index)
    })
  }

  return (
    <span
      data-volume-point={index}
      onPointerDown={handlePointerDown}
      onDoubleClick={handleDoubleClick}
      className="absolute z-20 size-2.5 -translate-1/2 rotate-45 cursor-move touch-none border border-accent bg-fg"
      style={{ left, top }}
    />
  )
}
