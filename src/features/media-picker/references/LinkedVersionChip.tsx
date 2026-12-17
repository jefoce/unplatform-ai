'use client'

import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import { createImageOutputUpload } from '@/lib/api/images'
import { linkGenerationFile } from '@/lib/api/uploads'
import { toastError } from '@/lib/notify'

import { ReferenceVersionChip } from './ReferenceVersionChip'

interface LinkedVersionChipProps {
  upload?: UploadItem
  onReplace?: (upload: UploadItem) => void
}

async function linkVersion(upload: UploadItem, versionId: string): Promise<UploadItem> {
  const { sourceRecordId } = upload

  if (isNil(sourceRecordId)) {
    throw new Error('This reference has no source record')
  }

  if (upload.kind === 'video') {
    return linkGenerationFile({ generationId: sourceRecordId, versionId })
  }

  return createImageOutputUpload({ recordId: sourceRecordId, outputId: versionId, versionId })
}

/**
 * Version chip for a linked reference. Reads the stack of the record the
 * reference was cut from and re-links the chosen version.
 */
export function LinkedVersionChip(props: LinkedVersionChipProps) {
  const { upload } = props

  if (isNil(upload) || isNil(upload.sourceRecordId) || isNil(props.onReplace)) {
    return null
  }

  const handleSelect = (versionId: string): void => {
    linkVersion(upload, versionId)
      .then((next) => {
        props.onReplace?.(next)
      })
      .catch(toastError)
  }

  return (
    <ReferenceVersionChip
      recordId={upload.sourceRecordId}
      versionCount={2}
      selectedVersionId={upload.refVersionId ?? null}
      onSelect={handleSelect}
    />
  )
}
