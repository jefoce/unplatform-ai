import type { MediaKind } from '@/core/media/media-types'
import { plural } from '@/core/text'

const REFERENCE_MASK_UNAVAILABLE = "This model can't use reference images for masks"

/**
 * The shared "takes up to N references" phrase.
 */
export function referenceLimitClause(max: number): string {
  return `takes up to ${plural(max, 'reference')}`
}

/**
 * The one reference limit text for every picker.
 */
export function referenceLimitText(max: number): string {
  return `This model ${referenceLimitClause(max)}.`
}

/**
 * Why a kind has no slot, with the mask wording only on a mask surface.
 */
export function referenceNoneText(kind: MediaKind, isMask = false): string {
  if (isMask) {
    return REFERENCE_MASK_UNAVAILABLE
  }

  return `This model does not take ${kind} references`
}
