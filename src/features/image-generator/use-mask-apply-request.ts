'use client'

import { useEffect } from 'react'
import { isNil } from 'lodash-es'

import {
  clearMaskApplyRequest,
  useMaskApplyRequestStore,
} from '@/features/shared/mask-apply-request'

import { storeMaskGeneration } from './image-submit'

/**
 * Stores an applied mask set once the image prompt bar is mounted.
 */
export function useMaskApplyRequest(): void {
  const masks = useMaskApplyRequestStore((state) => {
    return state.masks
  })

  useEffect(() => {
    if (isNil(masks)) {
      return
    }

    clearMaskApplyRequest()
    void storeMaskGeneration(masks)
  }, [masks])
}
