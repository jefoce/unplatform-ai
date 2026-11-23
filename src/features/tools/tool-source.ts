import type { ToolRecordSource } from '@/core/schemas/tool-record'
import { type HistoryItem, isVideoItem } from '@/lib/feed/output-items'

/**
 * Source payload for a tool run on one saved output.
 */
export function recordSource(item: HistoryItem): ToolRecordSource {
  if (isVideoItem(item)) {
    return { recordKind: 'video', recordId: item.recordId }
  }

  return { recordKind: 'image', recordId: item.recordId, outputId: item.id }
}
