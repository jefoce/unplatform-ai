'use client'

import { create } from 'zustand'

import type { ImagePreset } from '@/core/presets/image/types'

interface MaskAvailabilityState {
  isLoaded: boolean
  ready: readonly ImagePreset[]
  setReady: (ready: readonly ImagePreset[]) => void
}

/**
 * Last ready mask model snapshot, read by the pure preset helpers.
 */
export const useMaskAvailabilityStore = create<MaskAvailabilityState>((set) => {
  const handleSetReady = (ready: readonly ImagePreset[]) => {
    set({ ready, isLoaded: true })
  }

  return { isLoaded: false, ready: [], setReady: handleSetReady }
})

/**
 * True until the first snapshot lands, so mask entry never blocks on boot.
 */
export function isMaskPresetAvailable(presetId: string): boolean {
  const { isLoaded, ready } = useMaskAvailabilityStore.getState()

  if (!isLoaded) {
    return true
  }

  return ready.some((preset) => {
    return preset.id === presetId
  })
}
