import { isNil } from 'lodash-es'

import type { MediaKindCounts } from '@/core/media/media-types'
import { canonicalizePrompt, referenceSlots, type RefSlot } from '@/core/prompt-tokens'
import type { GenerationRecord, RecordOutput } from '@/core/schemas/generation-record'
import { type ImageRecord, type ImageSavedOutput } from '@/core/schemas/image-record'

export function recordVersionCount(record: GenerationRecord | ImageRecord): number {
  return record.edits?.count ?? 0
}

export interface RecordSlots {
  counts: MediaKindCounts
  slots: Map<string, RefSlot>
}

/** Reference counts and slot positions from the record snapshot order. */
export function recordSlots(record: GenerationRecord): RecordSlots {
  return referenceSlots(record.input.references, (id) => {
    return record.inputsSnapshot[id]?.kind
  })
}

/** Reference counts and slot positions for an image record, whose refs are images. */
export function imageRecordSlots(record: ImageRecord): RecordSlots {
  const snapshot = record.inputsSnapshot ?? {}

  return referenceSlots(record.input.references, (id) => {
    return snapshot[id]?.kind ?? 'image'
  })
}

/** Reference counts by kind for a record prompt. */
function recordCounts(record: GenerationRecord): MediaKindCounts {
  return recordSlots(record).counts
}

/** Stored prompt canonicalized to positional slots. */
export function canonicalPrompt(record: GenerationRecord): string {
  return canonicalizePrompt(record.input.prompt, recordCounts(record))
}

/** Images sharing one record cost: saved outputs, else the planned count. */
export function imageShareCount(record: ImageRecord): number {
  const saved = record.outputs.filter((output) => {
    return output.status === 'saved'
  }).length

  if (saved > 0) {
    return saved
  }

  return Math.max(1, record.input.count)
}

export function hasCoverAlpha(record: ImageRecord | GenerationRecord): boolean {
  return record.edits?.hasAlpha ?? false
}

interface ItemAlphaParams {
  record: ImageRecord | GenerationRecord
  cover: string | null
  output: ImageSavedOutput | RecordOutput | null
}

export function itemHasAlpha(params: ItemAlphaParams): boolean {
  const { record, cover, output } = params

  if (!isNil(cover)) {
    return hasCoverAlpha(record)
  }

  return output?.hasAlpha ?? false
}
