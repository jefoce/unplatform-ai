import { z } from 'zod'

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
  versionId: z.string().min(1).optional(),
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

/**
 * Narrows an in-app pointer drag payload to a media item.
 */
export function isMediaDragPayload(value: unknown): value is MediaDragPayload {
  return MediaDragPayloadSchema.safeParse(value).success
}
