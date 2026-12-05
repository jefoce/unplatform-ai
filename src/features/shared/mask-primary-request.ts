'use client'

import { create } from 'zustand'

import type { ImageGridItem } from '@/lib/feed/output-items'

interface MaskPrimaryRequestStore {
  request: ImageGridItem | null
  open: (item: ImageGridItem) => void
  clear: () => void
}

/**
 * Carries a Tools mask pick from history to the image prompt bar.
 */
export const useMaskPrimaryRequestStore = create<MaskPrimaryRequestStore>((set) => {
  return {
    request: null,
    open: (item) => {
      set({ request: item })
    },
    clear: () => {
      set({ request: null })
    },
  }
})

/**
 * Queues one history image as the next mask primary.
 */
export function requestMaskPrimary(item: ImageGridItem): void {
  useMaskPrimaryRequestStore.getState().open(item)
}

/**
 * Drops a request once the prompt bar has applied it.
 */
export function clearMaskPrimaryRequest(): void {
  useMaskPrimaryRequestStore.getState().clear()
}
