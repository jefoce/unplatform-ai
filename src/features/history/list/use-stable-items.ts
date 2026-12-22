'use client'

import { useMemo } from 'react'

import type { HistoryItem } from '@/lib/feed/history-item'

/** Percent of an image run on this Mac. It moves while `updatedAt` stays the same. */
function runPercentOf(item: HistoryItem): number | '' {
  if ('runPercent' in item.source) {
    return item.source.runPercent ?? ''
  }

  return ''
}

const itemKey = (item: HistoryItem): string => {
  return [
    item.id,
    item.status,
    item.width ?? '',
    item.height ?? '',
    item.thumbSrc,
    String(item.favorite),
    String(item.canSelect),
    item.source.updatedAt,
    runPercentOf(item),
    item.maskRun?.id ?? '',
    String(item.maskRun?.isFailed ?? false),
  ].join(':')
}

/** Reuses the previous array while every item keeps the same layout values. */
export function useStableItems(items: HistoryItem[]): HistoryItem[] {
  const key = items.map(itemKey).join('|')

  const cached = useMemo(() => {
    return { key, items }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps -- key covers id, status, aspect, thumb, favorite, canSelect, updatedAt and percent

  return cached.items
}
