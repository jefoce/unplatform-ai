'use client'

import { type RefObject, useEffect, useState } from 'react'
import { isNil } from 'lodash-es'

/**
 * Current playback position from the element.
 * Kept out of the player state so a ticking video never re-renders the overlay.
 */
export function useVideoTime(videoRef: RefObject<HTMLVideoElement | null>): number {
  const [time, setTime] = useState(0)

  useEffect(() => {
    const video = videoRef.current

    if (isNil(video)) {
      return
    }

    const sync = () => {
      setTime(video.currentTime)
    }

    sync()
    video.addEventListener('timeupdate', sync)
    video.addEventListener('seeked', sync)
    video.addEventListener('durationchange', sync)

    return () => {
      video.removeEventListener('timeupdate', sync)
      video.removeEventListener('seeked', sync)
      video.removeEventListener('durationchange', sync)
    }
  }, [videoRef])

  return time
}
