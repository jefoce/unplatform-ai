import { isNil } from 'lodash-es'

import { isAttachedImage, isImageActive } from '@/core/schemas/image-record'
import { type HistoryItem, type ImageGridItem, isVideoItem } from '@/lib/feed/output-items'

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
 * Version the source opens at for an attached mask card.
 * A running run selects its own record id, which the version list shows as a pending row.
 */
export function attachedVersionIdOf(item: ImageGridItem): string | null {
  const attached = item.source.attachedTo

  if (isNil(attached)) {
    return null
  }

  if (isImageActive(item.source)) {
    return item.recordId
  }

  return attached.versionId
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
