'use client'

import { useEffect } from 'react'
import { isEmpty } from 'lodash-es'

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
    return !isEmpty(state.masks)
  })

  useEffect(() => {
    if (fileCount === 0 || hasMasks) {
      return
    }

    void restoreMaskDraft()
  }, [fileCount, hasMasks])
}
