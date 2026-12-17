'use client'

import { create } from 'zustand'

interface PlaybackGateState {
  wanted: Record<string, true>
  request: (id: string) => void
  cancel: (id: string) => void
}

const usePlaybackGateStore = create<PlaybackGateState>((set) => {
  return {
    wanted: {},
    request: (id) => {
      set((state) => {
        if (state.wanted[id] === true) {
          return state
        }

        return { wanted: { ...state.wanted, [id]: true } }
      })
    },
    cancel: (id) => {
      set((state) => {
        if (state.wanted[id] !== true) {
          return state
        }

        const next = { ...state.wanted }

        delete next[id]

        return { wanted: next }
      })
    },
  }
})

/**
 * Marks a player the user asked to play.
 * Only a user play action calls this.
 */
export function requestPlayback(id: string): void {
  usePlaybackGateStore.getState().request(id)
}

/**
 * Clears the intent when the user pauses or the player unmounts.
 */
export function cancelPlayback(id: string): void {
  usePlaybackGateStore.getState().cancel(id)
}

/**
 * True when the user asked this player to play.
 */
export function useWantsPlayback(id: string): boolean {
  return usePlaybackGateStore((state) => {
    return state.wanted[id] === true
  })
}

/**
 * The single place a video starts.
 * Opening a menu, a tool panel, a viewer or a version never calls it.
 */
export function playVideo(element: HTMLVideoElement | null): void {
  if (element?.paused !== true) {
    return
  }

  void Promise.resolve(element.play()).catch(() => {
    // A rejected play leaves the video paused and the play control visible.
  })
}
