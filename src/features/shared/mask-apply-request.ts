'use client'

import { create } from 'zustand'

import type { MaskAreaRect, MaskAreaShape } from '@/core/mask/areas'
import type { MaskRegion } from '@/core/mask/regions'

interface OpenMaskApplyParams {
  masks: string[]
  rects: (MaskAreaRect | null)[]
  shapes: MaskAreaShape[]
  regions: MaskRegion[]
}

interface MaskApplyRequestStore {
  masks: string[] | null
  rects: (MaskAreaRect | null)[] | null
  shapes: MaskAreaShape[] | null
  regions: MaskRegion[] | null
  open: (params: OpenMaskApplyParams) => void
  clear: () => void
}

/**
 * Carries an applied mask set from the editor to the image prompt bar.
 */
export const useMaskApplyRequestStore = create<MaskApplyRequestStore>((set) => {
  return {
    masks: null,
    rects: null,
    shapes: null,
    regions: null,
    open: (params) => {
      set({
        masks: params.masks,
        rects: params.rects,
        shapes: params.shapes,
        regions: params.regions,
      })
    },
    clear: () => {
      set({ masks: null, rects: null, shapes: null, regions: null })
    },
  }
})

/**
 * Queues one applied mask set for the prompt box MASK ref.
 */
export function requestMaskApply(params: OpenMaskApplyParams): void {
  useMaskApplyRequestStore.getState().open(params)
}

/**
 * Drops a request once the prompt bar has stored it.
 */
export function clearMaskApplyRequest(): void {
  useMaskApplyRequestStore.getState().clear()
}
