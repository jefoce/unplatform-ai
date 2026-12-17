import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

export function sizeOf(item: HistoryItem): PixelSize | null {
  if (isNil(item.width) || isNil(item.height)) {
    return null
  }

  return { width: item.width, height: item.height }
}

export function durationOf(item: HistoryItem): number | null {
  if (!isVideoItem(item)) {
    return null
  }

  return item.source.output?.durationSec ?? null
}
