'use client'

import { create } from 'zustand'

import type { PixelSize } from '@/core/media/geometry'

export interface MaskEditorGenerate {
  reason: string | null
  onGenerate: (masks: string[]) => void
}

export interface MaskEditorOpenRequest {
  uploadId: string
  src: string
  size: PixelSize
  generate: MaskEditorGenerate
  maskRefs?: string[]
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
 * Queues one upload for the mask editor with its generate callback.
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
