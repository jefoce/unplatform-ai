'use client'

import { create } from 'zustand'

interface PromptTouchStore {
  epochs: Record<string, number>
  reset: (scopeKey: string) => void
}

/**
 * Tells the prompt badge hook that Clear emptied a prompt on purpose.
 */
export const usePromptTouchStore = create<PromptTouchStore>((set) => {
  return {
    epochs: {},
    reset: (scopeKey) => {
      set((state) => {
        return { epochs: { ...state.epochs, [scopeKey]: (state.epochs[scopeKey] ?? 0) + 1 } }
      })
    },
  }
})
