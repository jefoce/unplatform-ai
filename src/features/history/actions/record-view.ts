import { isNonEmptyString } from '@/core/guards'
import { recordFriendlyError } from '@/core/provider-errors'
import type { FriendlyError } from '@/core/provider-errors/types'
import type { GenerationRecord } from '@/core/schemas/generation-record'

/**
 * Friendly error for a record, or null when there is no raw text.
 */
export function recordError(record: GenerationRecord): FriendlyError | null {
  if (!isNonEmptyString(record.error)) {
    return null
  }

  return recordFriendlyError({
    kind: 'video',
    presetId: record.input.presetId,
    provider: record.provider,
    raw: record.error,
    httpCode: record.errorStatus,
  })
}
