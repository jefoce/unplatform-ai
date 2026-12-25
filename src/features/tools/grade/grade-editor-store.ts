'use client'

import { isNil } from 'lodash-es'
import { create } from 'zustand'

import { isRecordSource, type ToolSource } from '@/core/schemas/tool-record'
import type { ToolModeInput } from '@/core/tools/tool-mode-input'
import { useMediaPickerStore } from '@/features/media-picker/picker/store'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'
import { type HistoryItem, isVideoItem, recordSource } from '@/lib/feed/history-item'

/**
 * `viewer` shows Grade as a second mode of the open item viewer. `modal` is for an input
 * without a card on show, like an upload.
 */
type GradeHost = 'viewer' | 'modal'

export interface GradeEditorRequest {
  source: ToolSource
  versionId: string | null
  isVideo: boolean
  host: GradeHost
}

interface GradeEditorStore {
  request: GradeEditorRequest | null
  sessionId: number

  /**
   * Leaves Grade, after a question when there are changes. Set by the open editor.
   */
  cancel: (() => void) | null
  open: (request: GradeEditorRequest) => void
  close: () => void
  setCancel: (cancel: (() => void) | null) => void
}

export const useGradeEditorStore = create<GradeEditorStore>((set) => {
  return {
    request: null,
    sessionId: 0,
    cancel: null,
    open: (request) => {
      set((state) => {
        return { request, sessionId: state.sessionId + 1 }
      })
    },
    close: () => {
      set({ request: null, cancel: null })
    },
    setCancel: (cancel) => {
      set({ cancel })
    },
  }
})

// The viewer can close without asking Grade, for example when its item is deleted.
useHistoryViewerStore.subscribe((viewer) => {
  const { request, close } = useGradeEditorStore.getState()

  if (isNil(viewer.selectedId) && request?.host === 'viewer') {
    close()
  }
})

/**
 * Switches the viewer of a History item to Grade, opening it first when needed.
 */
export function openGradeForItem(item: HistoryItem, versionId: string | null): void {
  const viewer = useHistoryViewerStore.getState()

  if (!isNil(versionId)) {
    useHistoryVersionStore.getState().openVersion({ recordId: item.recordId, versionId })
  }

  if (viewer.selectedId !== item.id && viewer.selectedId !== item.recordId) {
    viewer.openRecord({ id: item.id, kind: item.recordKind })
  }

  useGradeEditorStore.getState().open({
    source: recordSource(item),
    versionId,
    isVideo: isVideoItem(item),
    host: 'viewer',
  })
}

/**
 * Opens Grade on the input of tool mode.
 */
export function openGradeForInput(input: ToolModeInput): void {
  const { source, versionId, mediaKind } = input

  useGradeEditorStore
    .getState()
    .open({ source, versionId, isVideo: mediaKind === 'video', host: 'modal' })
}

export function closeGradeEditor(): void {
  useGradeEditorStore.getState().close()
}

/**
 * Answers Escape and the close button of the modal around Grade.
 */
export function cancelGradeEditor(): void {
  // The picker for a match lies over the modal, so a click in it is not a click outside.
  if (!isNil(useMediaPickerStore.getState().request)) {
    return
  }

  const active = document.activeElement

  // The first Escape only leaves a value or name field.
  if (active instanceof HTMLInputElement && !isNil(active.closest('[data-grade-panel]'))) {
    active.blur()

    return
  }

  const { cancel, close } = useGradeEditorStore.getState()

  if (isNil(cancel)) {
    close()

    return
  }

  cancel()
}

/**
 * True while the viewer of this record shows Grade.
 */
export function useIsGrading(recordId: string | null): boolean {
  return useGradeEditorStore((state) => {
    const { request } = state

    if (isNil(request) || request.host !== 'viewer' || !isRecordSource(request.source)) {
      return false
    }

    return request.source.recordId === recordId
  })
}
