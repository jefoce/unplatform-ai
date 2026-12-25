'use client'

import { isNil, omit } from 'lodash-es'
import { create } from 'zustand'

import { createToolModeStore } from '@/features/shared/tool-mode-store'

/** Picked tool and its options, apart from the Image and Video tabs. */
export const useClipToolModeStore = createToolModeStore()

/** `runId` is null until the server has answered. The clip is taken from the click on. */
export interface ClipRunEntry {
  runId: string | null
  isCancelled: boolean
}

interface ClipRunState {
  runs: Record<string, ClipRunEntry>

  /** False when a tool works on the clip already. */
  reserve: (clipId: string) => boolean
  setRun: (clipId: string, change: Partial<ClipRunEntry>) => void
  release: (clipId: string) => void
}

/** Running tool of each clip, one at a time. An entry leaves when the clip has its result. */
export const useClipRunStore = create<ClipRunState>((set, get) => {
  return {
    runs: {},
    reserve: (clipId) => {
      if (clipId in get().runs) {
        return false
      }

      set((state) => {
        return { runs: { ...state.runs, [clipId]: { runId: null, isCancelled: false } } }
      })

      return true
    },
    setRun: (clipId, change) => {
      set((state) => {
        const entry = state.runs[clipId]

        if (isNil(entry)) {
          return state
        }

        return { runs: { ...state.runs, [clipId]: { ...entry, ...change } } }
      })
    },
    release: (clipId) => {
      set((state) => {
        return { runs: omit(state.runs, clipId) }
      })
    },
  }
})
