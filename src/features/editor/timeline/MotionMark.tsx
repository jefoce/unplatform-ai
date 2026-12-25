'use client'

import { isNil } from 'lodash-es'
import type { MouseEvent } from 'react'

import { movePointsAt, pointFrames, removePointsAt } from '@/core/editor/clip-points'

import { changeSelected, editSelected } from '../editor-commands'
import { useEditorStore } from '../editor-store'
import { seekTo } from '../playback-store'
import { type GestureMove, useGesture } from '../use-gesture'

interface MotionMarkProps {
  index: number

  /** Names of the settings with a point here. */
  title: string
  left: number
  timeSec: number
  perFrame: number
}

/** All points of one moment. Click to go there, drag to move them, double-click to remove them. */
export function MotionMark(props: MotionMarkProps) {
  const { index, title, left, timeSec, perFrame } = props
  const { commit, cancelDrag } = useEditorStore.getState()

  const handleMove = (move: GestureMove) => {
    const { dx } = move

    changeSelected((clip) => {
      const frame = pointFrames(clip)[index]

      if (isNil(frame)) {
        return clip
      }

      return movePointsAt(clip, { frame, toFrame: frame + dx / perFrame })
    })
  }

  const handlePointerDown = useGesture({
    onMove: handleMove,
    onEnd: commit,
    onCancel: cancelDrag,
  })

  const handleClick = (event: MouseEvent<HTMLElement>) => {
    event.stopPropagation()
    seekTo(timeSec)
  }

  const handleDoubleClick = (event: MouseEvent<HTMLElement>) => {
    event.stopPropagation()

    editSelected((clip) => {
      const frame = pointFrames(clip)[index]

      if (isNil(frame)) {
        return clip
      }

      return removePointsAt(clip, frame)
    })
  }

  return (
    <span
      data-motion-point={index}
      title={title}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      onDoubleClick={handleDoubleClick}
      className="absolute top-3/4 z-20 size-3 -translate-1/2 rotate-45 cursor-ew-resize touch-none border border-page bg-accent"
      style={{ left }}
    />
  )
}
