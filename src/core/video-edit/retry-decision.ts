import { isDownloadFailure } from '../download-failure'
import { isNonEmptyString } from '../guards'
import { INTERRUPT_SENDING_TEXT, JOB_LOST_TEXT } from '../provider-errors/app'
import type { GenerationRecord } from '../schemas/generation-record'
import { isFailedEditRun } from './edit-runs'

/**
 * What a retry of an edit does. `download` fetches a result that is already paid. `uncertain`
 * starts a new paid run although the first one may have been charged. `paid` starts one after
 * a plain failure.
 */
type EditRetry = 'blocked' | 'download' | 'uncertain' | 'paid'

/**
 * Only a send without an answer, or a job that was never seen to end, can hide a charge.
 */
export function editRetryOf(record: GenerationRecord): EditRetry {
  if (!isFailedEditRun(record)) {
    return 'blocked'
  }

  if (isDownloadFailure(record)) {
    return 'download'
  }

  const isUnanswered =
    record.error === INTERRUPT_SENDING_TEXT || record.error?.startsWith(JOB_LOST_TEXT) === true

  const isLost = record.status === 'expired' && isNonEmptyString(record.job?.id)

  if (isUnanswered || isLost) {
    return 'uncertain'
  }

  return 'paid'
}
