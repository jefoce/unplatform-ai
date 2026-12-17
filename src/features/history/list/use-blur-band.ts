'use client'

import { useBlurPreviewStore } from '@/features/tools/blur-preview-store'

interface BlurBand {
  src: string | null
  isVisible: boolean
}

/**
 * Focus contour image and its live visibility for one version.
 */
export function useBlurBand(recordId: string, versionId: string | null): BlurBand {
  const src = useBlurPreviewStore((state) => {
    if (state.recordId !== recordId || state.versionId !== versionId) {
      return null
    }

    return state.band
  })

  const isVisible = useBlurPreviewStore((state) => {
    if (state.recordId !== recordId || state.versionId !== versionId) {
      return false
    }

    return state.isBandVisible
  })

  return { src, isVisible }
}
