import type { DragEvent } from 'react'

import { MEDIA_DRAG_TYPE } from '@/core/media/drag-payload'

/**
 * Accepts a media tile drag over a drop target, copying rather than moving.
 */
export function allowMediaDrop(event: DragEvent): void {
  if (event.dataTransfer.types.includes(MEDIA_DRAG_TYPE)) {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
}
