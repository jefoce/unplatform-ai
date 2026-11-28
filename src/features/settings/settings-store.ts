'use client'

import { create } from 'zustand'

import { PROVIDER_KIND_IDS, STORAGE_PROVIDER_IDS } from '@/core/providers/types'

export const SETTINGS_SECTION_IDS = [
  ...PROVIDER_KIND_IDS,
  ...STORAGE_PROVIDER_IDS,
  'storage',
  'engine',
] as const

export type SettingsSection = (typeof SETTINGS_SECTION_IDS)[number]

interface SettingsState {
  open: boolean
  section: SettingsSection
  openSettings: (section?: SettingsSection) => void
  closeSettings: () => void
}

export const useSettingsStore = create<SettingsState>((set) => {
  return {
    open: false,
    section: 'openrouter',
    openSettings: (section = 'openrouter') => {
      set({ open: true, section })
    },
    closeSettings: () => {
      set({ open: false })
    },
  }
})

/** Opens the settings modal, optionally at one section. */
export function openSettings(section?: SettingsSection): void {
  useSettingsStore.getState().openSettings(section)
}
