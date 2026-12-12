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

  const shapes = useMaskApplyRequestStore((state) => {
    return state.shapes
  })

  const prompts = useMaskApplyRequestStore((state) => {
    return state.prompts
  })

  const regions = useMaskApplyRequestStore((state) => {
    return state.regions
  })

  const refs = useMaskApplyRequestStore((state) => {
    return state.refs
  })

  useEffect(() => {
    if (
      isNil(masks) ||
      isNil(rects) ||
      isNil(shapes) ||
      isNil(prompts) ||
      isNil(regions) ||
      isNil(refs)
    ) {
      return
    }

    clearMaskApplyRequest()
    void storeMaskGeneration({ masks, rects, shapes, prompts, regions, refs })
  }, [masks, rects, shapes, prompts, regions, refs])
}
