'use client'

import { create } from 'zustand'

import type { ImageGridItem } from '@/lib/feed/output-items'

export interface UseMaskRequest {
  item: ImageGridItem
  versionId: string | null
}

interface UseMaskRequestStore {
  request: UseMaskRequest | null
  open: (request: UseMaskRequest) => void
  clear: () => void
}

/**
 * Carries one Use mask pick to the studio shell.
 */
export const useUseMaskRequestStore = create<UseMaskRequestStore>((set) => {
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
 * Queues one history image for mask mode.
 */
export function requestUseMask(request: UseMaskRequest): void {
  useUseMaskRequestStore.getState().open(request)
}

/**
 * Drops a request once the shell has applied it.
 */
export function clearUseMaskRequest(): void {
  useUseMaskRequestStore.getState().clear()
}
