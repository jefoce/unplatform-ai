'use client'

import { create } from 'zustand'

interface MaskBrushPreviewStore {
  isHovering: boolean
  isPressed: boolean
  setHovering: (isHovering: boolean) => void
  setPressed: (isPressed: boolean) => void
}

/**
 * Slider hover and press state for the brush footprint preview.
 */
export const useMaskBrushPreviewStore = create<MaskBrushPreviewStore>((set) => {
  return {
    isHovering: false,
    isPressed: false,
    setHovering: (isHovering) => {
      set({ isHovering })
    },
    setPressed: (isPressed) => {
      set({ isPressed })
    },
  }
})
