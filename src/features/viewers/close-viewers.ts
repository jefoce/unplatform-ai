'use client'

import { isFunction, isNil } from 'lodash-es'

import { closePreview, usePreviewStore } from '@/features/preview/preview-store'
import { useHistoryVersionStore } from '@/features/shared/history-version-store'
import { useHistoryViewerStore } from '@/features/shared/history-viewer-store'

const VERSION_CLEAR_IDLE_TIMEOUT_MS = 1_000

let versionClearIdle: number | null = null
let versionClearTimer: number | null = null

function clearVersionsIfClosed(): void {
  versionClearIdle = null
  versionClearTimer = null

  if (isNil(useHistoryViewerStore.getState().selectedId)) {
    useHistoryVersionStore.getState().clear()
  }
}

/**
 * Clears viewer version state in idle time after the close frame.
 * A reopened viewer keeps its viewed version.
 */
export function scheduleViewerVersionClear(): void {
  if (!isNil(versionClearIdle) && isFunction(window.cancelIdleCallback)) {
    window.cancelIdleCallback(versionClearIdle)
    versionClearIdle = null
  }

  if (!isNil(versionClearTimer)) {
    window.clearTimeout(versionClearTimer)
    versionClearTimer = null
  }

  if (isFunction(window.requestIdleCallback)) {
    versionClearIdle = window.requestIdleCallback(clearVersionsIfClosed, {
      timeout: VERSION_CLEAR_IDLE_TIMEOUT_MS,
    })

    return
  }

  versionClearTimer = window.setTimeout(clearVersionsIfClosed, 0)
}

/**
 * Closes the media preview and the history details viewer.
 */
export function closeViewers(): void {
  closePreview()
  useHistoryViewerStore.getState().close()
  scheduleViewerVersionClear()
}

/**
 * Remembers the open viewer and returns a close that only acts while it is still the one shown.
 * An action that finishes after the user moved on must not close what they look at now.
 */
export function viewerCloser(): () => boolean {
  const { selectedId } = useHistoryViewerStore.getState()
  const { request } = usePreviewStore.getState()

  return () => {
    const isSameRecord = useHistoryViewerStore.getState().selectedId === selectedId
    const isSamePreview = usePreviewStore.getState().request === request

    if (!isSameRecord || !isSamePreview) {
      return false
    }

    closeViewers()

    return true
  }
}
