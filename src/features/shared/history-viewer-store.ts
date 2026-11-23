'use client'

import { create } from 'zustand'

import { clearViewerZooms } from '@/ui/zoom-store'

import { useHistoryVersionStore } from './history-version-store'

interface HistoryViewerState {
  selectedId: string | null
  open: (id: string) => void
  close: () => void
  navigate: (id: string) => void
}

/** Record shown in the history details viewer. Not persisted. */
export const useHistoryViewerStore = create<HistoryViewerState>((set) => {
  return {
    selectedId: null,
    open: (id) => {
      useHistoryVersionStore.getState().startToolsRunWindow()
      set({ selectedId: id })
    },
    close: () => {
      clearViewerZooms()
      set({ selectedId: null })
    },
    navigate: (id) => {
      clearViewerZooms()
      set({ selectedId: id })
    },
  }
})
