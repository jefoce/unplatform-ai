'use client'

import { create } from 'zustand'

import { DEFAULT_EXPORT, type ExportSettings } from '@/core/editor/export-settings'

interface ExportState {
  settings: ExportSettings
  change: (change: Partial<ExportSettings>) => void
}

/** Export settings of this session. They stay when the menu closes. */
export const useExportSettings = create<ExportState>((set) => {
  return {
    settings: DEFAULT_EXPORT,
    change: (change) => {
      set((state) => {
        return { settings: { ...state.settings, ...change } }
      })
    },
  }
})

export function changeExport(change: Partial<ExportSettings>): void {
  useExportSettings.getState().change(change)
}
