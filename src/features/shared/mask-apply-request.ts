'use client'

import { create } from 'zustand'

interface MaskApplyRequestStore {
  masks: string[] | null
  open: (masks: string[]) => void
  clear: () => void
}

/**
 * Carries an applied mask set from the editor to the image prompt bar.
 */
export const useMaskApplyRequestStore = create<MaskApplyRequestStore>((set) => {
  return {
    masks: null,
    open: (masks) => {
      set({ masks })
    },
    clear: () => {
      set({ masks: null })
    },
  }
})

/**
 * Queues one applied mask set for the prompt box MASK ref.
 */
export function requestMaskApply(masks: string[]): void {
  useMaskApplyRequestStore.getState().open(masks)
}

/**
 * Drops a request once the prompt bar has stored it.
 */
export function clearMaskApplyRequest(): void {
  useMaskApplyRequestStore.getState().clear()
}
