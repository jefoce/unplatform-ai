'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'
import { create } from 'zustand'

import type { MaskArea } from '@/core/mask/areas'
import type { ToolDestination } from '@/core/tools/tool-origin'
import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import type { ToolInputUpload } from '@/features/media-picker/tool-input/tool-input-display-types'
import {
  type MaskEditorOpenRequest,
  type MaskEditorRef,
  type MaskRefsBridge,
  providedMaskRefsBridge,
} from '@/features/shared/mask-editor-request'
import type { ImageGridItem } from '@/lib/feed/history-item'

import type { MaskEditorMode } from './mask-editor-types'

export interface MaskEditorRequest {
  recordId: string | null
  versionId: string | null
  uploadId: string | null
  src: string
  width: number
  height: number
  hasAlpha: boolean
  maskRefs?: string[]
  maskAreas?: MaskArea[]
  refs?: MaskEditorRef[]
  maskRefsBridge?: MaskRefsBridge
  presetId?: string
  mode?: MaskEditorMode
  destination?: ToolDestination
  source?: ToolAvailabilityEntry
}

interface MaskEditorStore {
  request: MaskEditorRequest | null
  sessionId: number
  open: (request: MaskEditorRequest) => void
  close: () => void
}

export const useMaskEditorStore = create<MaskEditorStore>((set) => {
  return {
    request: null,
    sessionId: 0,
    open: (request) => {
      set((state) => {
        const previous = state.request

        const isSameTarget =
          !isNil(previous) &&
          previous.mode === request.mode &&
          previous.recordId === request.recordId &&
          previous.versionId === request.versionId &&
          previous.uploadId === request.uploadId &&
          previous.src === request.src

        const sessionId = isSameTarget ? state.sessionId : state.sessionId + 1

        return { request, sessionId }
      })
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
    hasAlpha: item.hasAlpha,
  }
}

export function openMaskEditor(item: ImageGridItem, versionId?: string): void {
  const bridge = providedMaskRefsBridge()
  const recordPresetId = item.source.input.presetId
  const resolved = bridge?.resolveForRecord(recordPresetId)

  if (!isNil(bridge) && isNil(resolved)) {
    toast.error(bridge.getRecordOpenReason(recordPresetId))

    return
  }

  const presetId = resolved ?? recordPresetId

  useMaskEditorStore.getState().open({
    ...maskTargetOf(item, versionId),
    maskAreas: item.source.input.maskDoc?.areas ?? [],
    maskRefsBridge: bridge ?? undefined,
    presetId,
  })
}

/**
 * Opens the clean up editor on one card version.
 */
export function openCleanUpEditor(item: ImageGridItem, versionId?: string | null): void {
  useMaskEditorStore
    .getState()
    .open({ ...maskTargetOf(item, versionId ?? undefined), mode: 'clean-up' })
}

/**
 * Opens the clean up editor for a tool-mode run. The result becomes a new item.
 */
interface OpenToolCleanUpEditorParams {
  item: ImageGridItem
  versionId?: string | null
  source?: ToolAvailabilityEntry | null
}

export function openToolCleanUpEditor(params: OpenToolCleanUpEditorParams): void {
  const { item, versionId, source } = params

  useMaskEditorStore.getState().open({
    ...maskTargetOf(item, versionId ?? undefined),
    mode: 'clean-up',
    destination: 'new-item',
    source: source ?? undefined,
  })
}

interface OpenToolCleanUpUploadParams {
  upload: ToolInputUpload
  source?: ToolAvailabilityEntry | null
}

/**
 * Opens the clean up editor on an upload for a tool-mode run.
 */
export function openToolCleanUpUploadEditor(params: OpenToolCleanUpUploadParams): void {
  const { upload, source } = params

  useMaskEditorStore.getState().open({
    recordId: null,
    versionId: null,
    uploadId: upload.uploadId,
    src: upload.src,
    width: upload.width,
    height: upload.height,
    hasAlpha: upload.hasAlpha,
    mode: 'clean-up',
    destination: 'new-item',
    source: source ?? undefined,
  })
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
    hasAlpha: request.hasAlpha,
    maskRefs: request.maskRefs ?? [],
    maskAreas: request.maskAreas ?? [],
    refs: request.refs ?? [],
    maskRefsBridge: request.maskRefsBridge,
    presetId: request.presetId,
  })
}

export function closeMaskEditor(): void {
  useMaskEditorStore.getState().close()
}
