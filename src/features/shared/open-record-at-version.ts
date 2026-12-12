import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import { openRecordAtVersion, type OpenRecordAtVersionParams } from '@/lib/open-record-at-version'

import { useHistoryVersionStore } from './history-version-store'
import { useHistoryViewerStore } from './history-viewer-store'

/**
 * Opens the history viewer at one edit version.
 */
export function applyOpenRecordAtVersion(params: OpenRecordAtVersionParams): void {
  const { recordId, versionId, kind, selectedId } = params

  useHistoryVersionStore.getState().openVersion({ recordId, versionId })
  useHistoryViewerStore.getState().openRecord({ id: selectedId ?? recordId, kind })
}

/**
 * Opens the source record when a linked upload points at one of its versions.
 */
export function openUploadVersion(upload: UploadItem): boolean {
  const { sourceRecordId, refVersionId, kind } = upload

  if (isNil(sourceRecordId) || isNil(refVersionId)) {
    return false
  }

  if (kind !== 'image' && kind !== 'video') {
    return false
  }

  openRecordAtVersion({ recordId: sourceRecordId, versionId: refVersionId, kind })

  return true
}
