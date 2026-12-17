'use client'

import { isFunction, isNil } from 'lodash-es'

import { closePreview } from '@/features/preview/preview-store'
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
