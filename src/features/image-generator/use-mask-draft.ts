'use client'

import { useEffect } from 'react'

import { maskDocFiles } from './mask-doc'
import { restoreMaskDraft } from './mask-draft'
import { useImageGeneratorStore } from './store'

/**
 * Restores the persisted mask draft after a reload.
 */
export function useMaskDraft(): void {
  const fileCount = useImageGeneratorStore((state) => {
    return maskDocFiles(state.maskDoc).length
  })

  const hasMasks = useImageGeneratorStore((state) => {
    return state.masks.length > 0
  })

  useEffect(() => {
    if (fileCount === 0 || hasMasks) {
      return
    }

    void restoreMaskDraft()
  }, [fileCount, hasMasks])
}
