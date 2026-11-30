'use client'

import { create } from 'zustand'

interface BlurPreviewShowParams {
  recordId: string
  image: string
  band: string | null
}

interface BlurPreviewState {
  recordId: string | null
  image: string | null
  band: string | null
  isBandVisible: boolean
  show: (params: BlurPreviewShowParams) => void
  setBandVisible: (isVisible: boolean) => void
  clear: () => void
}

/**
 * Live Blur background preview the viewer paints over the stage.
 */
export const useBlurPreviewStore = create<BlurPreviewState>((set) => {
  return {
    recordId: null,
    image: null,
    band: null,
    isBandVisible: false,
    show: ({ recordId, image, band }) => {
      set({ recordId, image, band })
    },
    setBandVisible: (isBandVisible) => {
      set({ isBandVisible })
    },
    clear: () => {
      set({ recordId: null, image: null, band: null, isBandVisible: false })
    },
  }
})
