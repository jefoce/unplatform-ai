import type { MediaDragPayload } from '@/core/media/drag-payload'
import type { UploadItem } from '@/core/schemas/upload-item'
import { fetchUploadsByIds } from '@/lib/api/generations'
import { createImageOutputUpload } from '@/lib/api/images'

/**
 * Turns a dropped picker tile into an upload, null when it went away.
 */
export async function resolveMediaDrag(payload: MediaDragPayload): Promise<UploadItem | null> {
  if (payload.kind === 'output') {
    return createImageOutputUpload({ recordId: payload.recordId, outputId: payload.outputId })
  }

  const uploads = await fetchUploadsByIds([payload.uploadId])

  return uploads[0] ?? null
}
