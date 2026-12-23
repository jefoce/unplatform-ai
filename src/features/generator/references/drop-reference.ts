'use client'

import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { dropReferenceItem } from '@/features/shared/references/drop-reference-item'

import { linkRecordReference } from '../record-input'
import { useGeneratorStore } from '../store/store'

async function linkDroppedRecord(record: GenerationRecord, versionId?: string): Promise<void> {
  await linkRecordReference(record, versionId)
}

function addDroppedUploads(uploads: UploadItem[]): void {
  useGeneratorStore.getState().addReferences(uploads)
}

/**
 * Adds a dropped history record or picker tile as a reference.
 */
export function dropReference(payload: unknown): void {
  dropReferenceItem({ payload, linkRecord: linkDroppedRecord, add: addDroppedUploads })
}
