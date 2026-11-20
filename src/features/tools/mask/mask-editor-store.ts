'use client'

import { create } from 'zustand'

import type { ImageGridItem } from '@/lib/feed/output-items'

export interface MaskEditorRequest {
  recordId: string
  versionId: string | null
  src: string
  width: number
  height: number
}

interface MaskEditorStore {
  request: MaskEditorRequest | null
  open: (request: MaskEditorRequest) => void
  close: () => void
}

export const useMaskEditorStore = create<MaskEditorStore>((set) => {
  return {
    request: null,
    open: (request) => {
      set({ request })
    },
    close: () => {
      set({ request: null })
    },
  }
})

/**
 * Resolves the version and fallback source for one image.
 */
function maskTargetOf(item: ImageGridItem, versionId?: string): MaskEditorRequest {
  const coverId = item.source.edits?.coverId
  const outputId = item.output?.id

  return {
    recordId: item.recordId,
    versionId: versionId ?? coverId ?? outputId ?? null,
    src: item.mediaSrc,
    width: item.width ?? 1,
    height: item.height ?? 1,
  }
}

export function openMaskEditor(item: ImageGridItem, versionId?: string): void {
  useMaskEditorStore.getState().open(maskTargetOf(item, versionId))
}

export function closeMaskEditor(): void {
  useMaskEditorStore.getState().close()
}
