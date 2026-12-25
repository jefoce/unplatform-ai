'use client'

import type { Timed } from '@/core/scene/key-track'
import { cn } from '@/lib/cn'

import { KeyMark } from './KeyMark'
import { openTrack } from './scene-actions'
import type { SceneTrack } from './scene-store'

const TITLES = {
  move: 'Move',
  pose: 'Pose',
  face: 'Face',
  camera: 'Camera',
} satisfies Record<SceneTrack, string>

interface TimelineLaneProps {
  track: SceneTrack
  keys: readonly Timed[]
  isActive: boolean
  onRetime: (from: number, to: number) => void
}

/** Keys of one kind. The name opens the panel that changes them. */
export function TimelineLane(props: TimelineLaneProps) {
  const { track, keys, isActive } = props

  const handleOpen = () => {
    openTrack(track)
  }

  return (
    <div className="flex h-5 items-center gap-2">
      <button
        type="button"
        aria-pressed={isActive}
        onClick={handleOpen}
        className={cn(
          'w-11 shrink-0 rounded-chip text-left text-xxs font-medium text-fg-3 transition hover:text-fg focus-visible:text-fg',
          isActive && 'text-accent',
        )}
      >
        {TITLES[track]}
      </button>
      <div data-lane className="relative mx-2 h-px min-w-0 flex-1 bg-hover-strong">
        {keys.map((key, index) => {
          return (
            <KeyMark
              // Keys keep their order while dragged, so the index is stable.
              // eslint-disable-next-line react/no-array-index-key
              key={index}
              track={track}
              at={key.at}
              isActive={isActive}
              onRetime={props.onRetime}
            />
          )
        })}
      </div>
    </div>
  )
}
