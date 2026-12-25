'use client'

import { omit } from 'lodash-es'
import { create } from 'zustand'

import { createToolModeStore } from '@/features/shared/tool-mode-store'

/** Picked tool and its options, apart from the Image and Video tabs. */
export const useClipToolModeStore = createToolModeStore()

/** Run id by clip id. An entry leaves when the clip has its result. */
interface ClipRunState {
  runs: Record<string, string>
  setRun: (clipId: string, runId: string) => void
  dropRun: (clipId: string) => void
}

export const useClipRunStore = create<ClipRunState>((set) => {
  return {
    runs: {},
    setRun: (clipId, runId) => {
      set((state) => {
        return { runs: { ...state.runs, [clipId]: runId } }
      })
    },
    dropRun: (clipId) => {
      set((state) => {
        return { runs: omit(state.runs, clipId) }
      })
    },
  }
})
