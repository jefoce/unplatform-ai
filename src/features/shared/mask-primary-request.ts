'use client'

import { create } from 'zustand'

import type { ImageGridItem } from '@/lib/feed/output-items'

/**
 * One history image and the version the picker selected.
 */
export interface MaskPrimaryRequest {
  item: ImageGridItem
  versionId?: string
}

interface MaskPrimaryRequestStore {
  request: MaskPrimaryRequest | null
  open: (request: MaskPrimaryRequest) => void
  clear: () => void
}

/**
 * Carries a Tools mask pick from history to the image prompt bar.
 */
export const useMaskPrimaryRequestStore = create<MaskPrimaryRequestStore>((set) => {
  return {
    request: null,
    open: (request) => {
      set({ request })
    },
    clear: () => {
      set({ request: null })
    },
  }
})

/**
 * Queues one history image as the next mask primary.
 */
export function requestMaskPrimary(item: ImageGridItem, versionId?: string): void {
  useMaskPrimaryRequestStore.getState().open({ item, versionId })
}

/**
 * Drops a request once the prompt bar has applied it.
 */
export function clearMaskPrimaryRequest(): void {
  useMaskPrimaryRequestStore.getState().clear()
}
