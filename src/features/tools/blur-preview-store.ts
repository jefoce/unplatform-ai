'use client'

import { create } from 'zustand'

interface BlurPreviewShowParams {
  recordId: string
  versionId: string
  image: string
  band: string | null
  depth: string | null
  focusDepth: number | null
}

interface BlurPreviewState {
  recordId: string | null
  versionId: string | null
  image: string | null
  band: string | null
  depth: string | null
  focusDepth: number | null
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
    depth: null,
    focusDepth: null,
    isBandVisible: false,
    show: ({ recordId, versionId, image, band, depth, focusDepth }) => {
      set({ recordId, versionId, image, band, depth, focusDepth })
    },
    setBandVisible: (isBandVisible) => {
      set({ isBandVisible })
    },
    resetTarget: () => {
      // Keeps the band visibility so a focus drag shows its new contour.
      set({
        recordId: null,
        versionId: null,
        image: null,
        band: null,
        depth: null,
        focusDepth: null,
      })
    },
    clear: () => {
      set({
        recordId: null,
        versionId: null,
        image: null,
        band: null,
        depth: null,
        focusDepth: null,
        isBandVisible: false,
      })
    },
  }
})
