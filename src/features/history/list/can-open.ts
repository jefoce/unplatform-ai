import { isNil } from 'lodash-es'

import { isAttachedImage } from '@/core/schemas/image-record'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

/**
 * Videos open at any status, images once the output is saved.
 * A mask run card opens its source record instead.
 */
export function canOpenItem(item: HistoryItem): boolean {
  if (!isNil(item.toolRunId)) {
    return false
  }

  if (isVideoItem(item)) {
    return true
  }

  if (isAttachedImage(item.source)) {
    return true
  }

  return item.output?.status === 'saved'
}

/**
 * Ids the viewer can step through, placeholders left out.
 */
export function openableViewOrder(items: HistoryItem[]): string[] {
  return items
    .filter((item) => {
      return canOpenItem(item)
    })
    .map((item) => {
      return item.id
    })
}
