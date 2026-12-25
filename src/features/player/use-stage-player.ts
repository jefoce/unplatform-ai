'use client'

import { type RefObject, useEffect } from 'react'

import { registerStagePlayer } from '@/lib/stage-players'

import { playVideo, requestPlayback } from './playback-gate'

interface UseStagePlayerParams {
  id: string
  videoRef: RefObject<HTMLVideoElement | null>
  acquire: (id: string) => void
}

/** Lets a tool next to the stage start this video and follow it. */
export function useStagePlayer(params: UseStagePlayerParams): void {
  const { id, videoRef, acquire } = params

  useEffect(() => {
    return registerStagePlayer(id, {
      element: () => {
        return videoRef.current
      },
      start: () => {
        requestPlayback(id)
        acquire(id)
        playVideo(videoRef.current)
      },
    })
  }, [acquire, id, videoRef])
}
