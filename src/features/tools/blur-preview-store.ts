'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

export const BLUR_DOTS_HOLD_MS = 400
export const BLUR_DOTS_FADE_MS = 200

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
  dotsFocus: number | null
  isDotsVisible: boolean
  show: (params: BlurPreviewShowParams) => void
  setBandVisible: (isVisible: boolean) => void
  showDots: (focus: number | null) => void
  hideDotsSoon: () => void
  hideDots: () => void
  resetTarget: () => void
  clear: () => void
}

type DotsTimeoutId = ReturnType<typeof setTimeout>

let dotsTimer: DotsTimeoutId | null = null

function clearDotsTimer(): void {
  if (!isNil(dotsTimer)) {
    clearTimeout(dotsTimer)
    dotsTimer = null
  }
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
      clearDotsTimer()
      set({ dotsFocus, isDotsVisible: true })
    },
    hideDotsSoon: () => {
      clearDotsTimer()

      dotsTimer = setTimeout(() => {
        dotsTimer = null
        // The photo and dots crossfade on the layer, then the dots unmount.
        set({ isDotsVisible: false })
      }, BLUR_DOTS_HOLD_MS)
    },
    hideDots: () => {
      clearDotsTimer()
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
      clearDotsTimer()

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
