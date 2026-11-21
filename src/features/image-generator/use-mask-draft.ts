'use client'

import { useEffect } from 'react'

import { restoreMaskDraft } from './mask-draft'
import { useImageGeneratorStore } from './store'

/**
 * Restores the persisted mask draft after a reload.
 */
export function useMaskDraft(): void {
  const maskFiles = useImageGeneratorStore((state) => {
    return state.maskFiles
  })

  const hasMasks = useImageGeneratorStore((state) => {
    return state.masks.length > 0
  })

  useEffect(() => {
    if (maskFiles.length === 0 || hasMasks) {
      return
    }

    void restoreMaskDraft()
  }, [maskFiles, hasMasks])
}
