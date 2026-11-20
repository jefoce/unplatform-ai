'use client'

import { create } from 'zustand'

import type { MaskColor } from '@/core/tools/mask/masks'

interface MaskSetStore {
  activeId: MaskColor | null
  select: (id: MaskColor | null) => void
}

/**
 * Active chip, read as a selector so only chips and the canvas subscribe.
 */
export const useMaskSetStore = create<MaskSetStore>((set) => {
  return {
    activeId: null,
    select: (activeId) => {
      set({ activeId })
    },
  }
})
