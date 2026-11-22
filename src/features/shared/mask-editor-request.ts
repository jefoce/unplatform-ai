'use client'

import { create } from 'zustand'

import type { PixelSize } from '@/core/media/geometry'

export interface MaskEditorRef {
  id: string
  label: string
  src: string
}

export interface MaskEditorOpenRequest {
  uploadId: string
  src: string
  size: PixelSize
  maskRefs?: string[]
  refs?: MaskEditorRef[]
}

interface MaskEditorRequestStore {
  request: MaskEditorOpenRequest | null
  open: (request: MaskEditorOpenRequest) => void
  clear: () => void
}

/**
 * Carries a mask card open from the image generator to the editor.
 */
export const useMaskEditorRequestStore = create<MaskEditorRequestStore>((set) => {
  return {
    request: null,
    open: (request) => {
      set({ request })
    },
    clear: () => {
      set({ request: null })
    },
  }
})

/**
 * Queues one upload for the mask editor.
 */
export function requestMaskEditor(request: MaskEditorOpenRequest): void {
  useMaskEditorRequestStore.getState().open(request)
}

/**
 * Drops a request once the editor has consumed it.
 */
export function clearMaskEditorRequest(): void {
  useMaskEditorRequestStore.getState().clear()
}
