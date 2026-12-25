'use client'

import { isNil } from 'lodash-es'

import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { dropReferenceItem } from '@/features/shared/references/drop-reference-item'

import { linkRecordEdit, linkRecordReference } from '../record-input'
import { useGeneratorStore } from '../store/store'

async function linkDroppedRecord(record: GenerationRecord, versionId?: string): Promise<void> {
  if (useGeneratorStore.getState().tab === 'edit') {
    await linkRecordEdit(record, versionId)

    return
  }

  await linkRecordReference(record, versionId)
}

function addDroppedUploads(uploads: UploadItem[]): void {
  const store = useGeneratorStore.getState()

  const clip = uploads.find((upload) => {
    return upload.kind === 'video'
  })

  if (store.tab === 'edit' && !isNil(clip)) {
    store.setEditSource(clip)
  }

  store.addReferences(uploads)
}

/**
 * Adds a dropped history record or picker tile as a reference.
 */
export function dropReference(payload: unknown): void {
  dropReferenceItem({ payload, linkRecord: linkDroppedRecord, add: addDroppedUploads })
}
