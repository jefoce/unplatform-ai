import { isMediaDragPayload } from '@/core/media/drag-payload'

import { isHistoryRecordDrag } from './pointer-drag-payload'

/**
 * Accepts a history record or a picker tile as a reference drop.
 */
export function acceptsReferenceDrop(payload: unknown): boolean {
  return isHistoryRecordDrag(payload) || isMediaDragPayload(payload)
}
