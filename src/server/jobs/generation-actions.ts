import 'server-only'

import { isNil, isString } from 'lodash-es'

import { isDownloadFailure } from '@/core/download-failure'
import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import { messageOf } from '@/core/errors'
import { isNonEmptyString } from '@/core/guards'
import type { GenerationRecord, RecordJob } from '@/core/schemas/generation-record'
import { canCancelInGrace, inputIds } from '@/core/submit-state'
import { isGenerationActiveStatus } from '@/core/types'

import { exists } from '../fs/stat'
import { findMlxJob, stopMlxJob, upaiJobOf } from '../mlx/jobs'
import { downloadPaths } from '../paths'
import { getEndpointSync } from '../providers/custom/endpoint-source'
import { instanceIdOf } from '../providers/custom/record-instance'
import { toJobSnapshot } from '../providers/custom/video'
import { getVideoProvider } from '../providers/registry'
import type { JobSnapshot } from '../providers/types'
import {
  deleteGenerationFiles,
  getGeneration,
  listAttachedGenerations,
  saveGeneration,
} from '../repos/generations'
import { uploadIdsForSourceRecord } from '../repos/upload-record'
import { withLock } from '../sync/lock'
import { forgetDownload, isDownloadQueued, queueDownload } from './download-queue'
import { finishFinal, processRecord } from './poll-record'
import { deleteRecordCascade, videoMediaRefs } from './record-cascade'
import { assertNoPendingJobUsesRecord } from './record-delete-guard'
import { cancelScheduledSubmit } from './submit-queue'
import { assertNoBlockingToolsForRecords, cancelToolsForRecords } from './tool-queue'

export type DeleteResult = 'deleted' | 'not_found' | 'active'

export type CancelGenerationResult =
  'cancelled' | 'sent' | 'not_found' | 'endpoint_removed' | 'ended'

interface RunningCancel {
  instanceId: string
  job: RecordJob
}

type CancelLockedResult = CancelGenerationResult | RunningCancel

export type RetryDownloadResult =
  'queued' | 'not_found' | 'not_failed' | 'not_download_failure' | 'no_job' | 'expired'

/** Sets one record's favorite flag under its lock. */
export function setFavorite(id: string, isFavorite: boolean): Promise<GenerationRecord | null> {
  return withLock(id, async () => {
    const record = await getGeneration(id)

    if (!record) {
      return null
    }

    return saveGeneration({ ...record, favorite: isFavorite })
  })
}

/**
 * Deletes a record, active jobs and downloads are refused unless still in grace.
 */
export async function deleteGeneration(id: string): Promise<DeleteResult> {
  if (isDownloadQueued(id)) {
    return 'active'
  }

  const initial = await getGeneration(id)

  if (!initial) {
    return 'not_found'
  }

  if (isDownloadQueued(id) || !isNil(initial.download)) {
    return 'active'
  }

  if (isGenerationActiveStatus(initial.status) && !canCancelInGrace(initial)) {
    return 'active'
  }

  await assertNoPendingJobUsesRecord({ recordId: id })
  await cancelToolsForRecords({ recordIds: [id] })

  const result = await withLock(id, async (): Promise<DeleteResult> => {
    const record = await getGeneration(id)

    if (!record) {
      return 'not_found'
    }

    if (isDownloadQueued(id) || !isNil(record.download)) {
      return 'active'
    }

    if (isGenerationActiveStatus(record.status) && !canCancelInGrace(record)) {
      return 'active'
    }

    await assertNoPendingJobUsesRecord({ recordId: id })
    await assertNoBlockingToolsForRecords({ recordIds: [id] })

    if (canCancelInGrace(record)) {
      cancelScheduledSubmit(id)
    }

    await deleteGenerationFiles(id)

    await deleteRecordCascade({
      recordId: id,
      refs: videoMediaRefs(id),
      uploadIds: [...inputIds(record.input), ...(await uploadIdsForSourceRecord(id))],
    })

    forgetDownload(id)

    return 'deleted'
  })

  if (result === 'deleted') {
    await deleteAttachedRuns(id)
  }

  return result
}

/**
 * Deletes the finished edits of a deleted video. Running ones block the delete above.
 */
async function deleteAttachedRuns(sourceId: string): Promise<void> {
  for (const run of await listAttachedGenerations(sourceId)) {
    if (isGenerationActiveStatus(run.status)) {
      continue
    }

    await deleteGenerationFiles(run.id)

    await deleteRecordCascade({
      recordId: run.id,
      refs: videoMediaRefs(run.id),
      uploadIds: [...inputIds(run.input), ...(await uploadIdsForSourceRecord(run.id))],
    })

    forgetDownload(run.id)
  }
}

/** Cancels a grace generation, or stops a running custom job after the record lock drains. */
export async function cancelGeneration(id: string): Promise<CancelGenerationResult> {
  const running = await withLock(id, async (): Promise<CancelLockedResult> => {
    const record = await getGeneration(id)

    if (!record) {
      return 'not_found'
    }

    if (canCancelInGrace(record)) {
      cancelScheduledSubmit(id)
      await deleteGenerationFiles(id)
      forgetDownload(id)

      return 'cancelled'
    }

    const isCustomActive = record.provider === 'custom' && isGenerationActiveStatus(record.status)

    if (!isCustomActive || isNil(record.job)) {
      return 'sent'
    }

    const instanceId = instanceIdOf(record)

    if (instanceId === MLX_ENDPOINT_ID) {
      return cancelLocal(record, record.job)
    }

    if (isNil(getEndpointSync(instanceId))) {
      return 'endpoint_removed'
    }

    return { instanceId, job: record.job }
  })

  if (running === 'ended') {
    await settleLocal(id)
  }

  if (isString(running)) {
    return running
  }

  const provider = getVideoProvider(running.instanceId)

  if (isNil(provider.cancel)) {
    return 'sent'
  }

  const isAcked = await provider.cancel({
    jobId: running.job.id,
    submittedAt: running.job.submittedAt,
  })

  if (isAcked === false) {
    return 'sent'
  }

  return 'cancelled'
}

/** The engine runs in this app, so a run ends also when its local server does not answer. */
async function cancelLocal(
  record: GenerationRecord,
  job: RecordJob,
): Promise<CancelGenerationResult> {
  if (!stopMlxJob(job.id)) {
    return 'ended'
  }

  await saveGeneration({ ...record, status: 'cancelled', error: undefined })

  return 'cancelled'
}

/** Shows at once how a run ended that Cancel came too late for. */
async function settleLocal(id: string): Promise<void> {
  const record = await getGeneration(id)
  const job = findMlxJob(record?.job?.id ?? '')

  if (isNil(record) || isNil(job)) {
    return
  }

  if (job.status === 'failed') {
    const now = new Date().toISOString()

    await finishFinal({ id, status: 'failed', job: toJobSnapshot(upaiJobOf(job, '')), now })

    return
  }

  // A finished clip is saved by the next round when this one does not reach it.
  await processRecord(record).catch((error: unknown) => {
    console.error('[mlx] a finished clip was not saved yet', messageOf(error, 'unknown'))
  })
}

/** True when the provider copy has an expiry that has passed. */
function isJobExpired(expiresAt: number | undefined): boolean {
  return !isNil(expiresAt) && Date.now() > expiresAt
}

/** A failed copy or a job dropped by the age cutoff can still be fetched again. */
function isRetryableStatus(record: GenerationRecord): boolean {
  const isCandidate = record.status === 'failed' || record.status === 'expired'

  return isCandidate && isNil(record.output)
}

/** Reason the record cannot be retried, or null. A committed video needs no provider. */
function retryBlocked(record: GenerationRecord, hasVideo: boolean): RetryDownloadResult | null {
  if (record.status === 'failed' && !isDownloadFailure(record)) {
    return 'not_download_failure'
  }

  if (hasVideo) {
    return null
  }

  if (!isNonEmptyString(record.job?.id)) {
    return 'no_job'
  }

  if (isJobExpired(record.job.expiresAt)) {
    return 'expired'
  }

  return null
}

/** Re-queues the provider copy of a failed or expired record, never a paid resubmit. */
export async function retryDownload(id: string): Promise<RetryDownloadResult> {
  const queued = await withLock(id, async () => {
    const record = await getGeneration(id)

    if (!record) {
      return 'not_found'
    }

    if (!isRetryableStatus(record)) {
      return 'not_failed'
    }

    const hasVideo = await exists(downloadPaths(record.id).video)
    const blocked = retryBlocked(record, hasVideo)

    if (!isNil(blocked)) {
      return blocked
    }

    const expiresAt = record.job?.expiresAt

    const saved = await saveGeneration({
      ...record,
      status: 'in_progress',
      error: undefined,
      errorStatus: undefined,
      download: undefined,
    })

    const job: JobSnapshot = {
      status: 'completed',
      generationId: record.job?.generationId ?? null,
      expiresAt: expiresAt ?? null,
      urls: null,
      usage: null,
      error: null,
    }

    return { saved, job }
  })

  if (isString(queued)) {
    return queued
  }

  await queueDownload(queued.saved, queued.job)

  return 'queued'
}
