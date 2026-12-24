import { isNil, sortBy } from 'lodash-es'

import type { MaskRunBadge } from '@/core/feed/grid-item'
import { type ImageRecord, isAttachedImage, isImageActive } from '@/core/schemas/image-record'
import { type HistoryItem } from '@/lib/feed/history-item'
import { imageItems } from '@/lib/feed/image-items'

/**
 * Whether an attached record still owns a card state on its source record.
 */
function isAttachedRunCard(record: ImageRecord): boolean {
  return isAttachedImage(record) && (isImageActive(record) || record.status === 'failed')
}

function badgeOf(record: ImageRecord): MaskRunBadge {
  const isGrace = record.status === 'submitting' && record.submit?.stage === 'grace'
  let graceNotBefore: string | null = null

  if (isGrace) {
    graceNotBefore = record.submit?.notBefore ?? null
  }

  return {
    id: record.id,
    isFailed: record.status === 'failed',
    estimatedUsd: record.cost.estimatedUsd,
    graceNotBefore,
  }
}

/**
 * Latest run card per source record, so one source never shows two runs.
 */
function badgesBySource(records: readonly ImageRecord[]): Map<string, MaskRunBadge> {
  const badges = new Map<string, MaskRunBadge>()

  for (const record of sortBy(records, ['createdAt', 'id'])) {
    if (!isAttachedRunCard(record)) {
      continue
    }

    const sourceId = record.attachedTo?.recordId

    if (isNil(sourceId)) {
      continue
    }

    badges.set(sourceId, badgeOf(record))
  }

  return badges
}

/**
 * Image feed items where an attached mask run renders on its source card.
 * The attached record never becomes a card of its own.
 */
export function imageFeedItems(
  records: readonly ImageRecord[],
  isFavoriteOnly = false,
): HistoryItem[] {
  const badges = badgesBySource(records)

  return records
    .filter((record) => {
      return !isAttachedImage(record)
    })
    .flatMap((record) => {
      const badge = badges.get(record.id)

      return imageItems(record, isFavoriteOnly).map((item) => {
        if (isNil(badge)) {
          return item
        }

        return { ...item, maskRun: badge }
      })
    })
}
