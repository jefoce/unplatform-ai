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

/** Clip ids are only unique inside their project. */
export function clipRunKey(projectId: string, clipId: string): string {
  return `${projectId}:${clipId}`
}

interface ClipRunState {
  runs: Record<string, ClipRunEntry>

  /** False when a tool works on the clip already. */
  reserve: (key: string) => boolean
  setRun: (key: string, change: Partial<ClipRunEntry>) => void
  release: (key: string) => void
}

/** Running tool of each clip, one at a time. An entry leaves when the clip has its result. */
export const useClipRunStore = create<ClipRunState>((set, get) => {
  return {
    runs: {},
    reserve: (key) => {
      if (key in get().runs) {
        return false
      }

      set((state) => {
        return { runs: { ...state.runs, [key]: { runId: null, isCancelled: false } } }
      })

      return true
    },
    setRun: (key, change) => {
      set((state) => {
        const entry = state.runs[key]

        if (isNil(entry)) {
          return state
        }

        return { runs: { ...state.runs, [key]: { ...entry, ...change } } }
      })
    },
    release: (key) => {
      set((state) => {
        return { runs: omit(state.runs, key) }
      })
    },
  }
})
