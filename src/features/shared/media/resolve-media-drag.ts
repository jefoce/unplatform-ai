import { isNil } from 'lodash-es'

import type { MediaDragPayload } from '@/core/media/drag-payload'
import type { UploadItem } from '@/core/schemas/upload-item'
import { useMaskRefsStore } from '@/features/shared/mask-refs-store'
import { fetchUploadsByIds } from '@/lib/api/generations'
import { createImageOutputUpload } from '@/lib/api/images'
import { linkFolderFile } from '@/lib/api/uploads'

/**
 * Turns a dropped picker tile into an upload, null when it went away.
 */
export async function resolveMediaDrag(payload: MediaDragPayload): Promise<UploadItem | null> {
  if (payload.kind === 'output') {
    return createImageOutputUpload({
      recordId: payload.recordId,
      outputId: payload.outputId,
      versionId: payload.versionId,
    })
  }

  if (payload.kind === 'folder') {
    return linkFolderFile({ folderId: payload.folderId, relPath: payload.relPath })
  }

  const uploads = await fetchUploadsByIds([payload.uploadId])
  const upload = uploads[0]

  if (!isNil(upload)) {
    return upload
  }

  const local = useMaskRefsStore.getState().items.find((item) => {
    return item.id === payload.uploadId
  })

  return local?.upload ?? null
}
