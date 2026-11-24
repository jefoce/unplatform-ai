'use client'

import { create } from 'zustand'

interface UpscaleRequestState {
  outputId: string | null
  request: (outputId: string) => void
  clear: () => void
}

/**
 * One pending request from the card menu, consumed by the stage Tools pill.
 */
export const useUpscaleRequestStore = create<UpscaleRequestState>((set) => {
  return {
    outputId: null,
    request: (outputId) => {
      set({ outputId })
    },
    clear: () => {
      set({ outputId: null })
    },
  }
})
