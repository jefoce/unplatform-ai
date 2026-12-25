import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import type { TimelineHandoff } from '@/features/shared/timeline-handoff'
import { createImageOutputUpload } from '@/lib/api/images'
import { linkGenerationFile } from '@/lib/api/uploads'

/** A History item as an upload, which is what clips refer to. */
export function outputUpload(item: Omit<TimelineHandoff, 'label'>): Promise<UploadItem> {
  const { recordKind, recordId, outputId } = item
  const versionId = item.versionId ?? undefined

  if (recordKind === 'image' && !isNil(outputId)) {
    return createImageOutputUpload({ recordId, outputId, versionId })
  }

  return linkGenerationFile({ generationId: recordId, versionId })
}
