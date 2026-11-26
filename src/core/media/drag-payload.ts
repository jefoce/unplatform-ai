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

const MediaDragPayloadSchema = z.discriminatedUnion('kind', [UploadDragSchema, OutputDragSchema])

export type MediaDragPayload = z.infer<typeof MediaDragPayloadSchema>

export function mediaDragJson(payload: MediaDragPayload): string {
  return JSON.stringify(payload)
}

let currentMediaDrag: MediaDragPayload | null = null

function clearCurrentMediaDrag(): void {
  currentMediaDrag = null
}

/**
 * Payload of the in-app drag in progress, set on dragstart.
 * Dragover cannot read getData, so this is the only source there.
 */
export function currentMediaDragPayload(): MediaDragPayload | null {
  return currentMediaDrag
}

/**
 * Writes the media payload on a drag, copying rather than moving.
 * Also remembers the drag until dragend so dragover can show it.
 */
export function setMediaDrag(dataTransfer: DataTransfer, payload: MediaDragPayload): void {
  currentMediaDrag = payload
  dataTransfer.setData(MEDIA_DRAG_TYPE, mediaDragJson(payload))
  dataTransfer.effectAllowed = 'copy'

  if (typeof document !== 'undefined') {
    document.removeEventListener('dragend', clearCurrentMediaDrag)
    document.addEventListener('dragend', clearCurrentMediaDrag, { once: true })
  }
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
