import { isNil } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import { referenceSlots, slotToken } from '@/core/prompt-tokens'

/**
 * What one Reference action did. Only `added` changed the draft.
 */
export type ReferenceOutcome = 'added' | 'already-attached' | 'blocked' | 'cancelled' | 'failed'

export const REFERENCE_ALREADY_ATTACHED = 'Already attached'

interface AttachedTextParams {
  id: string
  references: readonly string[]
  uploadsById: UploadsById
}

/**
 * Names the slot an attached upload already has.
 */
export function attachedText(params: AttachedTextParams): string {
  const { id, references, uploadsById } = params

  const { slots } = referenceSlots(references, (reference) => {
    return uploadsById[reference]?.kind
  })

  const slot = slots.get(id)

  if (isNil(slot)) {
    return REFERENCE_ALREADY_ATTACHED
  }

  return `Already ${slotToken(slot)}`
}
