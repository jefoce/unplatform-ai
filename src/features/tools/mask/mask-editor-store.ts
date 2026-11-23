'use client'

import { create } from 'zustand'

import type {
  MaskEditorOpenRequest,
  MaskEditorRef,
  MaskRefsBridge,
} from '@/features/shared/mask-editor-request'
import type { ImageGridItem } from '@/lib/feed/output-items'

export interface MaskEditorRequest {
  recordId: string | null
  versionId: string | null
  uploadId: string | null
  src: string
  width: number
  height: number
  maskRefs?: string[]
  refs?: MaskEditorRef[]
  maskRefsBridge?: MaskRefsBridge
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
    uploadId: null,
    src: item.mediaSrc,
    width: item.width ?? 1,
    height: item.height ?? 1,
  }
}

export function openMaskEditor(item: ImageGridItem, versionId?: string): void {
  useMaskEditorStore.getState().open(maskTargetOf(item, versionId))
}

/**
 * Opens the editor on one upload, as the image generator mask primary.
 */
export function openUploadMaskEditor(request: MaskEditorOpenRequest): void {
  useMaskEditorStore.getState().open({
    recordId: null,
    versionId: null,
    uploadId: request.uploadId,
    src: request.src,
    width: request.size.width,
    height: request.size.height,
    maskRefs: request.maskRefs ?? [],
    refs: request.refs ?? [],
    maskRefsBridge: request.maskRefsBridge,
  })
}

export function closeMaskEditor(): void {
  useMaskEditorStore.getState().close()
}
