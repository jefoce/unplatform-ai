'use client'

import { type PointerEvent, useRef } from 'react'
import { clamp, isNil } from 'lodash-es'

import { cn } from '@/lib/cn'

import { openTrack } from './scene-actions'
import { type SceneTrack, useSceneStore } from './scene-store'

const DRAG_PIXELS = 3

interface KeyMarkProps {
  track: SceneTrack
  at: number
  isActive: boolean
  onRetime: (from: number, to: number) => void
}

interface KeyDrag {
  startX: number
  width: number
  startAt: number
  isMoving: boolean
}

/** Click goes to the key, drag moves it in time. */
export function KeyMark(props: KeyMarkProps) {
  const { track, at, isActive } = props
  const dragRef = useRef<KeyDrag | null>(null)

  const seconds = useSceneStore((state) => {
    return state.document.format.seconds
  })

  const handleDown = (event: PointerEvent<HTMLButtonElement>) => {
    const lane = event.currentTarget.closest('[data-lane]')

    event.currentTarget.setPointerCapture(event.pointerId)

    dragRef.current = {
      startX: event.clientX,
      startAt: at,
      width: lane?.getBoundingClientRect().width ?? 1,
      isMoving: false,
    }
  }

  const handleMove = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current

    if (isNil(drag)) {
      return
    }

    const moved = event.clientX - drag.startX

    drag.isMoving ||= Math.abs(moved) > DRAG_PIXELS

    if (drag.isMoving) {
      props.onRetime(at, clamp(drag.startAt + moved / drag.width, 0, 1))
    }
  }

  const handleUp = () => {
    dragRef.current = null
  }

  const handleJump = () => {
    if (!isActive) {
      openTrack(track)
    }

    useSceneStore.setState({ at, isPlaying: false })
  }

  return (
    <button
      type="button"
      aria-label={`Go to key at ${(at * seconds).toFixed(1)} s`}
      onPointerDown={handleDown}
      onPointerMove={handleMove}
      onPointerUp={handleUp}
      onPointerCancel={handleUp}
      onClick={handleJump}
      style={{ left: `${String(at * 100)}%` }}
      className="group/key absolute top-1/2 flex size-5 -translate-1/2 touch-none items-center justify-center"
    >
      <span
        aria-hidden
        className={cn(
          'size-2 rotate-45 bg-fg-3 transition group-hover/key:scale-140 group-focus-visible/key:scale-140',
          isActive && 'bg-accent',
        )}
      />
    </button>
  )
}
