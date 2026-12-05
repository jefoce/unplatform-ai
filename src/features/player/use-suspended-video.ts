'use client'

import { type RefObject, useEffect } from 'react'

interface UseSuspendedVideoParams {
  isSlotActive: boolean
  isSuspended: boolean
  videoRef: RefObject<HTMLVideoElement | null>
}

/**
 * Pauses a suspended video, including one that mounts while suspended.
 */
export function useSuspendedVideo(params: UseSuspendedVideoParams): void {
  const { isSlotActive, isSuspended, videoRef } = params

  useEffect(() => {
    if (!isSuspended) {
      return
    }

    videoRef.current?.pause()
  }, [isSuspended, isSlotActive, videoRef])
}
