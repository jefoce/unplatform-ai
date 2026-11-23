'use client'

import { create } from 'zustand'

interface MattingRequestState {
  outputId: string | null
  request: (outputId: string) => void
  clear: () => void
}

/**
 * One pending request from the card menu, consumed by the stage Tools pill.
 */
export const useMattingRequestStore = create<MattingRequestState>((set) => {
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

/**
 * Opens the stage Tools menu on background removal for one image output.
 */
export function requestRemoveBackground(outputId: string): void {
  useMattingRequestStore.getState().request(outputId)
}
