'use client'

import { useBlurPreviewStore } from '@/features/tools/blur-preview-store'

interface BlurBand {
  src: string | null
  isVisible: boolean
}

/**
 * Focus contour image and its live visibility for one record.
 */
export function useBlurBand(recordId: string): BlurBand {
  const src = useBlurPreviewStore((state) => {
    if (state.recordId !== recordId) {
      return null
    }

    return state.band
  })

  const isVisible = useBlurPreviewStore((state) => {
    if (state.recordId !== recordId) {
      return false
    }

    return state.isBandVisible
  })

  return { src, isVisible }
}
