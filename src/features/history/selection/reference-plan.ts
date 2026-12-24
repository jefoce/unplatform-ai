import type { MediaKind } from '@/core/media/media-types'
import type { ReferenceOutcome } from '@/features/shared/reference-outcome'
import {
  referenceLimitClause,
  referenceLimitText,
  referenceNoneText,
} from '@/features/shared/reference-text'
import type { HistoryItem } from '@/lib/feed/output-items'

interface ReferenceCapReasonParams {
  kind: MediaKind
  max: number
  free: number
  isMask: boolean
}

/**
 * Why the Reference action is blocked, or null when a slot is free.
 */
export function referenceCapReason(params: ReferenceCapReasonParams): string | null {
  const { kind, max, free, isMask } = params

  if (max <= 0) {
    return referenceNoneText(kind, isMask)
  }

  if (free <= 0) {
    return referenceLimitText(max)
  }

  return null
}

/**
 * What a batch did. `doneIds` need nothing more: added now, or attached before.
 */
export interface ReferenceBatch {
  doneIds: string[]
  added: number
  attached: number
  failed: number

  /** True when the model had no room for the next item. */
  isFull: boolean
}

/**
 * Adds the items one by one, in selection order.
 * An attached item takes no slot. A full model or a cancel stops the batch.
 */
export async function addReferenceBatch(
  items: readonly HistoryItem[],
  add: (item: HistoryItem) => Promise<ReferenceOutcome>,
): Promise<ReferenceBatch> {
  const batch: ReferenceBatch = { doneIds: [], added: 0, attached: 0, failed: 0, isFull: false }

  for (const item of items) {
    const outcome = await add(item)

    if (outcome === 'cancelled') {
      break
    }

    if (outcome === 'blocked') {
      batch.isFull = true
      break
    }

    if (outcome === 'failed') {
      batch.failed += 1
      continue
    }

    batch.doneIds.push(item.id)

    if (outcome === 'added') {
      batch.added += 1
    } else {
      batch.attached += 1
    }
  }

  return batch
}

interface ReferenceBatchTextParams {
  batch: ReferenceBatch
  total: number
  max: number
  modelTitle: string
}

/**
 * One toast for the whole batch, with what really happened. Null when nothing did.
 */
export function referenceBatchText(params: ReferenceBatchTextParams): string | null {
  const { batch, total, max, modelTitle } = params
  const { added, attached, failed, isFull } = batch

  if (added === 0 && attached === 0 && failed === 0 && !isFull) {
    return null
  }

  const noun = added === 1 ? 'reference' : 'references'
  const parts = [`Added ${added} of ${total}.`]

  if (added === total) {
    return `Added ${added} as ${noun}.`
  }

  if (attached > 0) {
    parts.push(`${attached} already attached.`)
  }

  if (failed > 0) {
    parts.push(`${failed} failed.`)
  }

  if (isFull) {
    parts.push(`${modelTitle} ${referenceLimitClause(max)}.`)
  }

  return parts.join(' ')
}
