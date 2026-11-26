import type { DragEvent } from 'react'

import { MEDIA_DRAG_TYPE } from '@/core/media/drag-payload'

/**
 * Accepts a media tile drag over a drop target, copying rather than moving.
 * Returns true when the drag carries an in-app media item.
 */
export function allowMediaDrop(event: DragEvent): boolean {
  const isMedia = event.dataTransfer.types.includes(MEDIA_DRAG_TYPE)

  if (!isMedia) {
    return false
  }

  event.preventDefault()
  event.dataTransfer.dropEffect = 'copy'

  return true
}
