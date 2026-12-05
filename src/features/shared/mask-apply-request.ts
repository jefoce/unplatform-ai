'use client'

import { create } from 'zustand'

import type { MaskAreaRect } from '@/core/mask/areas'

interface MaskApplyRequestStore {
  masks: string[] | null
  rects: (MaskAreaRect | null)[] | null
  open: (masks: string[], rects: (MaskAreaRect | null)[]) => void
  clear: () => void
}

/**
 * Carries an applied mask set from the editor to the image prompt bar.
 */
export const useMaskApplyRequestStore = create<MaskApplyRequestStore>((set) => {
  return {
    masks: null,
    rects: null,
    open: (masks, rects) => {
      set({ masks, rects })
    },
    clear: () => {
      set({ masks: null, rects: null })
    },
  }
})

/**
 * Queues one applied mask set for the prompt box MASK ref.
 */
export function requestMaskApply(masks: string[], rects: (MaskAreaRect | null)[]): void {
  useMaskApplyRequestStore.getState().open(masks, rects)
}

/**
 * Drops a request once the prompt bar has stored it.
 */
export function clearMaskApplyRequest(): void {
  useMaskApplyRequestStore.getState().clear()
}
