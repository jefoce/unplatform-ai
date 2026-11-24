'use client'

import { create } from 'zustand'

interface BlurPreviewShowParams {
  recordId: string
  image: string
}

interface BlurPreviewState {
  recordId: string | null
  image: string | null
  show: (params: BlurPreviewShowParams) => void
  clear: () => void
}

/**
 * Live Blur background preview the viewer paints over the stage.
 */
export const useBlurPreviewStore = create<BlurPreviewState>((set) => {
  return {
    recordId: null,
    image: null,
    show: ({ recordId, image }) => {
      set({ recordId, image })
    },
    clear: () => {
      set({ recordId: null, image: null })
    },
  }
})
