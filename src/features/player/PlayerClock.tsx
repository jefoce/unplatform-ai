'use client'

import type { RefObject } from 'react'

import { formatClock } from '@/lib/format'

import { useVideoTime } from './use-video-time'

interface PlayerClockProps {
  videoRef: RefObject<HTMLVideoElement | null>
  duration: number
}

/**
 * Playback position, isolated so ticking time never re-renders the overlay.
 */
export function PlayerClock(props: PlayerClockProps) {
  const { videoRef, duration } = props
  const time = useVideoTime(videoRef)

  return (
    <span className="ml-1 tabular-nums">
      {formatClock(time)} / {formatClock(duration)}
    </span>
  )
}
