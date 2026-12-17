import { isAttachedImage } from '@/core/schemas/image-record'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

/**
 * Viewer rows: a saved image output, a completed video, or a mask run card.
 */
export function isSavedItem(item: HistoryItem): boolean {
  if (isVideoItem(item)) {
    return item.status === 'completed'
  }

  if (isAttachedImage(item.source)) {
    return true
  }

  return item.output?.status === 'saved'
}
