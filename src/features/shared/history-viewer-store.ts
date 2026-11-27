'use client'

import { create } from 'zustand'

import type { RecordKind } from '@/core/feed/grid-item'
import { clearViewerZooms } from '@/ui/zoom-store'

import { useHistoryVersionStore } from './history-version-store'

interface OpenHistoryViewerParams {
  id: string
  kind: RecordKind
  placeholderSrc?: string
}

interface HistoryViewerState {
  selectedId: string | null
  selectedKind: RecordKind | null
  placeholderSrc: string | null
  open: (id: string, placeholderSrc?: string) => void
  openRecord: (params: OpenHistoryViewerParams) => void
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
    selectedKind: null,
    placeholderSrc: null,
    open: (id, placeholderSrc) => {
      useHistoryVersionStore.getState().startToolsRunWindow()
      set({ selectedId: id, selectedKind: null, placeholderSrc: placeholderSrc ?? null })
    },
    openRecord: (params) => {
      const { id, kind, placeholderSrc } = params

      useHistoryVersionStore.getState().startToolsRunWindow()
      set({ selectedId: id, selectedKind: kind, placeholderSrc: placeholderSrc ?? null })
    },
    close: () => {
      clearViewerZooms()
      set({ selectedId: null, selectedKind: null, placeholderSrc: null })
    },
    navigate: (id) => {
      clearViewerZooms()
      set({ selectedId: id, placeholderSrc: null })
    },
  }
})
