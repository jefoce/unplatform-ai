'use client'

import { create } from 'zustand'

import { clearViewerZooms } from '@/ui/zoom-store'

import { useHistoryVersionStore } from './history-version-store'

interface HistoryViewerState {
  selectedId: string | null
  placeholderSrc: string | null
  open: (id: string, placeholderSrc?: string) => void
  close: () => void
  navigate: (id: string) => void
}

/**
 * Record shown in the history details viewer.
 * Not persisted.
 */
export const useHistoryViewerStore = create<HistoryViewerState>((set) => {
  return {
    selectedId: null,
    placeholderSrc: null,
    open: (id, placeholderSrc) => {
      useHistoryVersionStore.getState().startToolsRunWindow()
      set({ selectedId: id, placeholderSrc: placeholderSrc ?? null })
    },
    close: () => {
      clearViewerZooms()
      set({ selectedId: null, placeholderSrc: null })
    },
    navigate: (id) => {
      clearViewerZooms()
      set({ selectedId: id, placeholderSrc: null })
    },
  }
})
