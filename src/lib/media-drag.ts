import { MEDIA_DRAG_TYPE, mediaDragJson, type MediaDragPayload } from '@/core/media/drag-payload'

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
