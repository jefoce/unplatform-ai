'use client'

import { create } from 'zustand'

export const BLUR_DOTS_FADE_MS = 100
export const BLUR_PHOTO_CROSSFADE_MS = 150

interface BlurPreviewShowParams {
  recordId: string | null
  versionId: string | null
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
  dotsFocus: number | null
  isDotsVisible: boolean
  show: (params: BlurPreviewShowParams) => void
  setBandVisible: (isVisible: boolean) => void
  showDots: (focus: number | null) => void
  hideDots: () => void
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
    dotsFocus: null,
    isDotsVisible: false,
    show: ({ recordId, versionId, image, band, depth, focusDepth }) => {
      set({ recordId, versionId, image, band, depth, focusDepth })
    },
    setBandVisible: (isBandVisible) => {
      set({ isBandVisible })
    },
    showDots: (dotsFocus) => {
      set({ dotsFocus, isDotsVisible: true })
    },
    hideDots: () => {
      set({ isDotsVisible: false })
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
        dotsFocus: null,
        isDotsVisible: false,
      })
    },
  }
})
