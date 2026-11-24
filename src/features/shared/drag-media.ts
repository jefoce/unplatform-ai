import { MEDIA_DRAG_TYPE } from '@/core/media/drag-payload'

/**
 * True when a drag carries local files or an in-app media item.
 */
export function carriesMedia(types: readonly string[]): boolean {
  return types.includes('Files') || types.includes(MEDIA_DRAG_TYPE)
}
