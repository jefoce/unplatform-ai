import type { MediaKind } from '@/core/media/media-types'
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

interface ReferencePlanParams {
  items: HistoryItem[]
  free: number
  max: number
  modelTitle: string
}

export interface ReferencePlan {
  targets: HistoryItem[]
  toast: string
}

/**
 * First M selected items that fill the free slots, plus one toast for the batch.
 */
export function referencePlan(params: ReferencePlanParams): ReferencePlan {
  const { items, free, max, modelTitle } = params
  const count = Math.max(0, Math.min(items.length, free))
  const targets = items.slice(0, count)

  if (count === items.length) {
    const noun = count === 1 ? 'reference' : 'references'

    return { targets, toast: `Added ${count} as ${noun}.` }
  }

  return {
    targets,
    toast: `Added ${count} of ${items.length}. ${modelTitle} ${referenceLimitClause(max)}.`,
  }
}
