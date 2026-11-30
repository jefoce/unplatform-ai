import { isNil } from 'lodash-es'

import { isNonEmptyString, isRecord } from '@/core/guards'
import type { MediaDragPayload } from '@/core/media/drag-payload'
import type { GenerationRecord } from '@/core/schemas/generation-record'

/**
 * A saved video card dragged onto a reference row.
 */
export interface HistoryRecordDrag {
  kind: 'record'
  record: GenerationRecord
}

/**
 * A reference tile dragged to a new position in its own row.
 */
export interface ReferenceReorderDrag {
  kind: 'reference-reorder'
  refId: string
}

export type PointerDragPayload = MediaDragPayload | HistoryRecordDrag | ReferenceReorderDrag

/**
 * Narrows a pointer drag payload to a saved video record.
 */
export function isHistoryRecordDrag(value: unknown): value is HistoryRecordDrag {
  return isRecord(value) && value.kind === 'record' && !isNil(value.record)
}

/**
 * Narrows a pointer drag payload to a reference reorder.
 */
export function isReferenceReorderDrag(value: unknown): value is ReferenceReorderDrag {
  return isRecord(value) && value.kind === 'reference-reorder' && isNonEmptyString(value.refId)
}
