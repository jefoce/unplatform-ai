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

  const rects = useMaskApplyRequestStore((state) => {
    return state.rects
  })

  const regions = useMaskApplyRequestStore((state) => {
    return state.regions
  })

  useEffect(() => {
    if (isNil(masks) || isNil(rects) || isNil(regions)) {
      return
    }

    clearMaskApplyRequest()
    void storeMaskGeneration({ masks, rects, regions })
  }, [masks, rects, regions])
}
