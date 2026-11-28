import { z } from 'zod'

export const MEDIA_DRAG_TYPE = 'application/x-upai-media'

/**
 * One picker tile dragged as an upload.
 */
const UploadDragSchema = z.object({
  kind: z.literal('upload'),
  uploadId: z.string().min(1),
})

/**
 * One picker tile dragged as a saved generation output.
 */
const OutputDragSchema = z.object({
  kind: z.literal('output'),
  recordId: z.string().min(1),
  outputId: z.string().min(1),
})

/**
 * One folder file dragged before it has an upload.
 */
const FolderDragSchema = z.object({
  kind: z.literal('folder'),
  folderId: z.string().min(1),
  relPath: z.string().min(1),
})

const MediaDragPayloadSchema = z.discriminatedUnion('kind', [
  UploadDragSchema,
  OutputDragSchema,
  FolderDragSchema,
])

export type MediaDragPayload = z.infer<typeof MediaDragPayloadSchema>

export function mediaDragJson(payload: MediaDragPayload): string {
  return JSON.stringify(payload)
}

/**
 * Parses the media payload of a drag, null for any other kind of drag.
 */
export function readMediaDrag(dataTransfer: DataTransfer): MediaDragPayload | null {
  const raw = dataTransfer.getData(MEDIA_DRAG_TYPE)

  if (raw === '') {
    return null
  }

  try {
    const parsed = MediaDragPayloadSchema.safeParse(JSON.parse(raw))

    if (!parsed.success) {
      return null
    }

    return parsed.data
  } catch {
    return null // not a media drag
  }
}
