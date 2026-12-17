'use client'

import { type RefObject, useEffect } from 'react'

interface UseVideoEventsParams {
  videoRef: RefObject<HTMLVideoElement | null>
  isActive: boolean
  src: string
  onDuration: (seconds: number) => void
  onPaused: (isPaused: boolean) => void
  onMuted: (isMuted: boolean) => void
}

/**
 * Attaches media listeners while the slot is active.
 * Syncs the initial state once.
 */
export function useVideoEvents(params: UseVideoEventsParams): void {
  const { videoRef, isActive, src, onDuration, onPaused, onMuted } = params

  useEffect(() => {
    const video = videoRef.current

    if (!isActive || !video) {
      return
    }

    onDuration(0)
    onPaused(video.paused)
    onMuted(video.muted)

    const syncDuration = () => {
      const isDurationValid = Number.isFinite(video.duration)
      const duration = isDurationValid ? video.duration : 0

      onDuration(duration)
    }

    const syncPaused = () => {
      onPaused(video.paused)
    }

    const syncMuted = () => {
      onMuted(video.muted)
    }

    video.addEventListener('loadedmetadata', syncDuration)
    video.addEventListener('durationchange', syncDuration)
    video.addEventListener('play', syncPaused)
    video.addEventListener('pause', syncPaused)
    video.addEventListener('ended', syncPaused)
    video.addEventListener('volumechange', syncMuted)
    syncDuration()

    return () => {
      video.removeEventListener('loadedmetadata', syncDuration)
      video.removeEventListener('durationchange', syncDuration)
      video.removeEventListener('play', syncPaused)
      video.removeEventListener('pause', syncPaused)
      video.removeEventListener('ended', syncPaused)
      video.removeEventListener('volumechange', syncMuted)
    }
  }, [isActive, onDuration, onMuted, onPaused, src, videoRef])
}
