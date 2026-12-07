import type { MediaKind } from '@/core/media/media-types'
import type { HistoryItem } from '@/lib/feed/output-items'

export const REFERENCE_MASK_UNAVAILABLE = "This model can't use reference images for masks"

interface ReferenceCapReasonParams {
  kind: MediaKind
  max: number
  free: number
}

/**
 * Why the Reference action is blocked, or null when a slot is free.
 */
export function referenceCapReason(params: ReferenceCapReasonParams): string | null {
  const { kind, max, free } = params

  if (max <= 0) {
    if (kind === 'image') {
      return REFERENCE_MASK_UNAVAILABLE
    }

    return `This model does not take ${kind} references`
  }

  if (free <= 0) {
    return `This model takes up to ${max} references.`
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
  toast: string | null
}

/**
 * First M selected items that fill the free slots, plus the overflow toast.
 */
export function referencePlan(params: ReferencePlanParams): ReferencePlan {
  const { items, free, max, modelTitle } = params
  const count = Math.max(0, Math.min(items.length, free))
  const targets = items.slice(0, count)

  if (count === items.length) {
    return { targets, toast: null }
  }

  return {
    targets,
    toast: `Added ${count} of ${items.length}. ${modelTitle} takes up to ${max} references.`,
  }
}
