'use client'

import { create } from 'zustand'

interface BlurPreviewShowParams {
  recordId: string
  versionId: string
  image: string
  band: string | null
}

interface BlurPreviewState {
  recordId: string | null
  versionId: string | null
  image: string | null
  band: string | null
  isBandVisible: boolean
  show: (params: BlurPreviewShowParams) => void
  setBandVisible: (isVisible: boolean) => void
  resetTarget: () => void
  clear: () => void
}

/**
 * Live Blur background preview the viewer paints over the stage.
 */
export const useBlurPreviewStore = create<BlurPreviewState>((set) => {
  return {
    recordId: null,
    versionId: null,
    image: null,
    band: null,
    isBandVisible: false,
    show: ({ recordId, versionId, image, band }) => {
      set({ recordId, versionId, image, band })
    },
    setBandVisible: (isBandVisible) => {
      set({ isBandVisible })
    },
    resetTarget: () => {
      // Keeps the band visibility so a focus drag shows its new contour.
      set({ recordId: null, versionId: null, image: null, band: null })
    },
    clear: () => {
      set({ recordId: null, versionId: null, image: null, band: null, isBandVisible: false })
    },
  }
})
