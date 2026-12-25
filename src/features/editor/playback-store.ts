'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import type { PlaybackEngine } from './preview/playback-engine'

interface PlaybackState {
  engine: PlaybackEngine | null
  timeSec: number
  isPlaying: boolean

  /** Why the preview can not draw, for example without WebGL. */
  error: string | null
  setEngine: (engine: PlaybackEngine | null) => void
  setTime: (timeSec: number) => void
  setPlaying: (isPlaying: boolean) => void
  setError: (error: string | null) => void
}

/** Playhead and transport. Kept apart from the project, because it changes ten times a second. */
export const usePlaybackStore = create<PlaybackState>((set) => {
  return {
    engine: null,
    timeSec: 0,
    isPlaying: false,
    error: null,
    setEngine: (engine) => {
      set({ engine })
    },
    setTime: (timeSec) => {
      set({ timeSec })
    },
    setPlaying: (isPlaying) => {
      set({ isPlaying })
    },
    setError: (error) => {
      set({ error })
    },
  }
})

export function togglePlay(): void {
  const { engine, isPlaying } = usePlaybackStore.getState()

  if (isNil(engine)) {
    return
  }

  if (isPlaying) {
    engine.pause()

    return
  }

  void engine.play()
}

export function seekTo(timeSec: number): void {
  usePlaybackStore.getState().engine?.scrub(Math.max(0, timeSec))
}

/** Playhead right now, more exact than the store while playing. */
export function playheadSec(): number {
  const { engine, timeSec } = usePlaybackStore.getState()

  return engine?.timeAt(performance.now()) ?? timeSec
}
