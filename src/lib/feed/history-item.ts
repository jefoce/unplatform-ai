import { isNil } from 'lodash-es'

import type { GridItem } from '@/core/feed/grid-item'
import { pixelAspect, videoRecordAspectNumber } from '@/core/media/aspect'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import { type ImageOutput, type ImageRecord } from '@/core/schemas/image-record'
import type { ToolRecordSource } from '@/core/schemas/tool-record'

export interface VideoGridItem extends GridItem {
  recordKind: 'video'
  source: GenerationRecord
}

export interface ImageGridItem extends GridItem {
  recordKind: 'image'
  source: ImageRecord
  output: ImageOutput | null
  costUsd: number | null
}

/** One view item plus the record it came from, so actions keep their data. */
export type HistoryItem = VideoGridItem | ImageGridItem

/** Accessible checkbox name: model plus the first 40 prompt characters. */
export function selectionLabel(item: HistoryItem): string {
  return `Select ${item.modelTitle} ${item.prompt.slice(0, 40)}`.trim()
}

export function isVideoItem(item: HistoryItem): item is VideoGridItem {
  return item.recordKind === 'video'
}

export function isImageItem(item: HistoryItem): item is ImageGridItem {
  return item.recordKind === 'image'
}

/**
 * Version id the card shows, null when the record has no edits.
 */
export function recordCoverVersion(item: HistoryItem): string | null {
  return item.source.edits?.coverId ?? null
}

/**
 * Tool source for one card, so callers never rebuild the shape by hand.
 */
export function recordSource(item: HistoryItem): ToolRecordSource {
  if (isVideoItem(item)) {
    return { recordKind: 'video', recordId: item.recordId }
  }

  return { recordKind: 'image', recordId: item.recordId, outputId: item.id }
}

/** Masonry aspect from output pixels, else the record ratio, else square for images. */
export function itemAspect(item: HistoryItem): number {
  const sized = pixelAspect(item.width, item.height)

  if (!isNil(sized)) {
    return sized
  }

  if (!isVideoItem(item)) {
    return 1
  }

  return videoRecordAspectNumber(item.source)
}
