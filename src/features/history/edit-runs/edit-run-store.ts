'use client'

import { create } from 'zustand'

import type { ToolRunView } from '@/features/tools/tool-run-types'

interface EditRunStore {
  runs: ToolRunView[]
  setRuns: (runs: ToolRunView[]) => void
}

/**
 * Edits running into videos on show, kept current by the watcher.
 */
export const useEditRunStore = create<EditRunStore>((set) => {
  return {
    runs: [],
    setRuns: (runs) => {
      set({ runs })
    },
  }
})
