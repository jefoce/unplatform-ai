'use client'

import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { dropReferenceItem } from '@/features/shared/references/drop-reference-item'
import { linkGenerationFile } from '@/lib/api/uploads'

import { addImageReferences } from './mask-replace'

async function linkDroppedImage(record: GenerationRecord, versionId?: string): Promise<void> {
  const upload = await linkGenerationFile({ generationId: record.id, versionId })

  addImageReferences([upload])
}

function addDroppedImageReferences(uploads: UploadItem[]): void {
  addImageReferences(uploads)
}

/**
 * Adds a dropped picker tile or history card as an image reference.
 */
export function dropImageReference(payload: unknown): void {
  dropReferenceItem({
    payload,
    linkRecord: linkDroppedImage,
    add: addDroppedImageReferences,
  })
}
