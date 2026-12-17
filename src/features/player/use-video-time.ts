'use client'

import { type RefObject, useEffect, useState } from 'react'
import { isNil } from 'lodash-es'

const COARSE_POINTER_QUERY = '(pointer: coarse)'

/**
 * True while the pointer or keyboard focus reveals the player controls.
 * A coarse pointer keeps them visible.
 */
function isPlayerEngaged(video: HTMLVideoElement): boolean {
  if (window.matchMedia(COARSE_POINTER_QUERY).matches) {
    return true
  }

  const root = video.closest('[data-player-root]')

  if (isNil(root)) {
    return true
  }

  return root.matches(':hover') || !isNil(root.querySelector(':focus-visible'))
}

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
      // Hidden controls need no repaint. The next tick resyncs once revealed.
      if (!video.paused && !isPlayerEngaged(video)) {
        return
      }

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
