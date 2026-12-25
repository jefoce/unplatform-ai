import { isNil } from 'lodash-es'

import { isNonEmptyString } from '../guards'
import type { GenerationRecord } from '../schemas/generation-record'
import { isGenerationActiveStatus } from '../types'

/**
 * True when an edit of another video ended without a result.
 * A cancelled one counts only with a reason, since a deleted version leaves a cancelled
 * record without one behind.
 */
export function isFailedEditRun(record: GenerationRecord): boolean {
  if (isNil(record.attachedTo)) {
    return false
  }

  if (record.status === 'cancelled') {
    return isNonEmptyString(record.error)
  }

  return record.status === 'failed' || record.status === 'expired'
}

/**
 * True while an edit still has something to show on the video it changes.
 */
export function isOpenEditRun(record: GenerationRecord): boolean {
  if (isNil(record.attachedTo)) {
    return false
  }

  return isGenerationActiveStatus(record.status) || isFailedEditRun(record)
}
