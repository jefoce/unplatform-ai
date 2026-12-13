'use client'

import { create } from 'zustand'

import type { MaskAreaRect, MaskAreaShape } from '@/core/mask/areas'
import type { MaskRegion } from '@/core/mask/regions'

import type { MaskEditorRef } from './mask-editor-request'

interface OpenMaskApplyParams {
  masks: string[]
  rects: (MaskAreaRect | null)[]
  shapes: MaskAreaShape[]
  prompts: (string | undefined)[]
  regions: MaskRegion[]
  refs: MaskEditorRef[]
}

interface MaskApplyRequestStore {
  masks: string[] | null
  rects: (MaskAreaRect | null)[] | null
  shapes: MaskAreaShape[] | null
  prompts: (string | undefined)[] | null
  regions: MaskRegion[] | null
  refs: MaskEditorRef[] | null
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
    prompts: null,
    regions: null,
    refs: null,
    open: (params) => {
      set({
        masks: params.masks,
        rects: params.rects,
        shapes: params.shapes,
        prompts: params.prompts,
        regions: params.regions,
        refs: params.refs,
      })
    },
    clear: () => {
      set({ masks: null, rects: null, shapes: null, prompts: null, regions: null, refs: null })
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
