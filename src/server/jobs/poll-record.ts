import 'server-only'

import { isNil } from 'lodash-es'

import { CUSTOM_VIDEO_MAX_WAIT_MS, PRICING_VERSION } from '@/core/constants'
import { MLX_ENDPOINT_ID } from '@/core/endpoints'
import { isNonEmptyString } from '@/core/guards'
import {
  ENDPOINT_REMOVED_TEXT,
  MLX_INTERRUPTED_TEXT,
  VIDEO_TIMEOUT_TEXT,
} from '@/core/provider-errors/app'
import type { GenerationRecord, JobStatus, RecordJob } from '@/core/schemas/generation-record'
import { isGenerationActiveStatus, TERMINAL_STATUSES } from '@/core/types'

import { recordHealthFromError, recordHealthOk } from '../health/endpoint-health'
import { errorTextOf } from '../providers/custom/custom-endpoint-errors'
import { getEndpointSync } from '../providers/custom/endpoint-source'
import { instanceIdOf } from '../providers/custom/record-instance'
import { ProviderError, type ProviderErrorKind } from '../providers/provider-error'
import { getVideoProvider } from '../providers/registry'
import type { JobSnapshot } from '../providers/types'
import { updateGeneration } from '../repos/generations'
import { logFinishedRunCost } from './cost-log'
import { queueDownload } from './download-queue'
import { mergeJob } from './poll-merge'
import { expireRecord, isAgedOut } from './record-expiry'
import { writeTransientOffline } from './transient-offline'

const RETRY_KINDS: readonly ProviderErrorKind[] = ['timeout', 'rate_limit', 'server']

/**
 * Fetches the latest job, then merges it under the record lock.
 */
export async function processRecord(record: GenerationRecord): Promise<void> {
  const current = record.job

  if (isNil(current) || !isNonEmptyString(current.id)) {
    return
  }

  let job = await pollJob({ record, current })

  if (!job) {
    return
  }

  if (isVideoDeadlineReached(record) && !TERMINAL_STATUSES.includes(job.status)) {
    await cancelVideoJob(record, current)
    await failActive(record.id, VIDEO_TIMEOUT_TEXT)

    return
  }

  if (isAgedOut(record, job.status)) {
    job = await pollJob({ record, current })

    if (!job) {
      return
    }

    if (isAgedOut(record, job.status)) {
      await expireRecord(record.id)

      return
    }
  }

  const status = job.status
  const now = new Date().toISOString()

  if (!TERMINAL_STATUSES.includes(status)) {
    await updateGeneration(record.id, (latest) => {
      return mergeJob({ record: latest, job, status, now })
    })

    return
  }

  await finishFinal({ id: record.id, status, job, now })
}

interface PollJobParams {
  record: GenerationRecord
  current: RecordJob
}

/** Returns null when the tick handled the provider error. */
async function pollJob(params: PollJobParams): Promise<JobSnapshot | null> {
  const { record, current } = params
  const instanceId = instanceIdOf(record)

  if (record.provider === 'custom' && isNil(getEndpointSync(instanceId))) {
    await failEndpointRemoved(record)

    return null
  }

  try {
    const snapshot = await getVideoProvider(instanceId).getJob({
      jobId: current.id,
      submittedAt: current.submittedAt,
    })

    if (record.provider === 'custom') {
      recordHealthOk(instanceId)
    }

    return snapshot
  } catch (error) {
    if (record.provider === 'custom') {
      const isOffline = recordHealthFromError({
        endpointId: instanceId,
        error,
        source: 'job',
        isJobRunning: true,
      })

      if (isOffline) {
        await writeTransientOffline(record.id, error)
      }
    }

    if (await handleJobError(record, error)) {
      await expireAged(record)

      return null
    }

    await expireAged(record)

    throw error
  }
}

async function expireAged(record: GenerationRecord): Promise<void> {
  if (!isAgedOut(record, record.status)) {
    return
  }

  await expireRecord(record.id)
}

function isVideoDeadlineReached(record: GenerationRecord): boolean {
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

async function cancelVideoJob(record: GenerationRecord, job: RecordJob): Promise<void> {
  const cancel = getVideoProvider(instanceIdOf(record)).cancel

  if (isNil(cancel)) {
    return
  }

  try {
    await cancel({ jobId: job.id, submittedAt: job.submittedAt })
  } catch {
    // Best effort. The deadline fails the record either way.
  }
}

async function failActive(id: string, error: string): Promise<void> {
  await updateGeneration(id, (latest) => {
    if (!isGenerationActiveStatus(latest.status)) {
      return null
    }

    return { ...latest, status: 'failed', error, errorStatus: undefined }
  })
}

function failEndpointRemoved(record: GenerationRecord): Promise<void> {
  const isLocal = instanceIdOf(record) === MLX_ENDPOINT_ID

  const error = isLocal ? MLX_INTERRUPTED_TEXT : ENDPOINT_REMOVED_TEXT

  return failActive(record.id, error)
}

interface FinishFinalParams {
  id: string
  status: JobStatus
  job: JobSnapshot
  now: string
}

async function finishFinal(params: FinishFinalParams): Promise<void> {
  const { id, status, job, now } = params

  const saved = await updateGeneration(id, (latest) => {
    const merged = mergeJob({ record: latest, job, status, now })

    if (isNil(merged) || isNil(merged.job)) {
      return null
    }

    const next = {
      ...merged,
      job: { ...merged.job, completedAt: merged.job.completedAt ?? now },
    }

    if (status === 'completed') {
      let costed = next

      if (isUnreportedCustomCost({ record: next, job })) {
        const actual = next.cost.estimatedUsd
        let isBilled: boolean | null = null

        if (!isNil(actual)) {
          isBilled = actual > 0
        }

        costed = {
          ...next,
          cost: {
            ...next.cost,
            actualUsd: actual,
            billed: isBilled,
            pricingVersion: PRICING_VERSION,
          },
        }
      }

      // The download queue owns the record until the poster and output exist.
      return { ...costed, status: 'in_progress', download: { startedAt: now } }
    }

    const fallback = status === 'expired' ? 'Job expired' : `Job ${status}`

    return { ...finalizeCost(next, job), error: job.error ?? fallback }
  })

  if (!isNil(saved)) {
    logFinishedRunCost({
      kind: 'video',
      id: saved.id,
      presetId: saved.preset.id,
      cost: saved.cost,
    })
  }

  if (!isNil(saved) && status === 'completed') {
    await queueDownload(saved, job)
  }
}

interface UnreportedCostParams {
  record: GenerationRecord
  job: JobSnapshot
}

/** A custom run that reports zero is treated as unreported. */
function isUnreportedCustomCost(params: UnreportedCostParams): boolean {
  const { record, job } = params
  const costUsd = job.usage?.costUsd

  return record.provider === 'custom' && (isNil(costUsd) || costUsd === 0)
}

function finalizeCost(record: GenerationRecord, job: JobSnapshot): GenerationRecord {
  if (!isNil(job.usage?.costUsd)) {
    return record
  }

  // A local run is never billed by the pack, so the resolved price is the actual cost.
  const actual = record.provider === 'custom' ? record.cost.estimatedUsd : 0
  let isBilled: boolean | null = null

  if (!isNil(actual)) {
    isBilled = actual > 0
  }

  return {
    ...record,
    cost: {
      ...record.cost,
      actualUsd: actual,
      billed: isBilled,
      pricingVersion: PRICING_VERSION,
    },
  }
}

/** Returns true when the error was handled and this tick should stop. */
async function handleJobError(record: GenerationRecord, error: unknown): Promise<boolean> {
  if (!(error instanceof ProviderError)) {
    return false
  }

  if (error.kind === 'not_found') {
    // The local engine forgets its jobs when the app closes.
    if (instanceIdOf(record) === MLX_ENDPOINT_ID) {
      await failEndpointRemoved(record)

      return true
    }

    await updateGeneration(record.id, (latest) => {
      if (!isGenerationActiveStatus(latest.status)) {
        return null
      }

      return { ...latest, status: 'failed', error: error.storedMessage, errorStatus: error.status }
    })

    return true
  }

  if (error.kind === 'auth' || error.kind === 'no_key') {
    const text = errorTextOf(error)

    await updateGeneration(record.id, (latest) => {
      if (latest.error === text) {
        return null
      }

      return { ...latest, error: text, errorStatus: error.status }
    })

    return true
  }

  return RETRY_KINDS.includes(error.kind)
}
