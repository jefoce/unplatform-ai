import 'server-only'

import { CUSTOM_VIDEO_MAX_WAIT_MS, MAX_JOB_AGE_MIN } from '@/core/constants'
import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import type { GenerationRecord, JobStatus } from '@/core/schemas/generation-record'
import { isGenerationActiveStatus } from '@/core/types'

import { instanceIdOf } from '../providers/custom/record-instance'
import { updateGeneration } from '../repos/generations'

/**
 * True while an active record has been running longer than the age bound.
 */
export function isAgedOut(record: GenerationRecord, status: JobStatus): boolean {
  if (status !== 'pending' && status !== 'in_progress') {
    return false
  }

  // Hours in the queue are normal on this Mac. The engine limits each run, and always ends it.
  if (record.provider === 'custom' && instanceIdOf(record) === MLX_ENDPOINT_ID) {
    return false
  }

  return Date.now() - Date.parse(record.createdAt) > MAX_JOB_AGE_MIN * 60_000
}

/**
 * Expires an active record once it passes the age bound.
 */
export async function expireRecord(id: string): Promise<void> {
  await updateGeneration(id, (latest) => {
    if (!isGenerationActiveStatus(latest.status)) {
      return null
    }

    return { ...latest, status: 'expired', error: 'Job expired' }
  })
}

/** A run at a custom endpoint that takes longer than any clip should. */
export function isVideoDeadlineReached(record: GenerationRecord): boolean {
  if (record.provider !== 'custom') {
    return false
  }

  // The MLX engine stops a run that takes too long. A long queue is no reason to fail.
  if (instanceIdOf(record) === MLX_ENDPOINT_ID) {
    return false
  }

  const createdAt = Date.parse(record.createdAt)

  return Number.isFinite(createdAt) && Date.now() - createdAt >= CUSTOM_VIDEO_MAX_WAIT_MS
}
