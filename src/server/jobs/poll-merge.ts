import 'server-only'

import { isNil } from 'lodash-es'

import { PRICING_VERSION } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'
import type { GenerationRecord, JobStatus, RecordProgress } from '@/core/schemas/generation-record'
import { isGenerationActiveStatus } from '@/core/types'

import type { JobProgress, JobSnapshot } from '../providers/types'

interface MergeJobParams {
  record: GenerationRecord
  job: JobSnapshot
  status: JobStatus
  now: string
}

/**
 * Applies one poll result to the freshest record. Null when it is no longer active.
 */
export function mergeJob(params: MergeJobParams): GenerationRecord | null {
  const { record, job, status, now } = params
  const current = record.job

  if (!isGenerationActiveStatus(record.status) || isNil(current)) {
    return null
  }

  const jobFields = {
    ...current,
    generationId: job.generationId ?? current.generationId,
    expiresAt: job.expiresAt ?? current.expiresAt,
  }

  if (status === 'in_progress' && !isNonEmptyString(current.startedAt)) {
    jobFields.startedAt = now
  }

  const error = status === 'failed' ? record.error : undefined
  const errorStatus = status === 'failed' ? record.errorStatus : undefined

  return applyUsageCost({
    record: {
      ...record,
      status,
      job: jobFields,
      progress: recordProgress(job.progress) ?? record.progress,
      error,
      errorStatus,
    },
    job,
  })
}

function recordProgress(progress: JobProgress | undefined): RecordProgress | undefined {
  if (isNil(progress)) {
    return undefined
  }

  return {
    percent: progress.percent,
    queuePosition: progress.queuePosition,
    waitingOn: progress.waitingOn,
  }
}

interface ApplyUsageCostParams {
  record: GenerationRecord
  job: JobSnapshot
}

function applyUsageCost(params: ApplyUsageCostParams): GenerationRecord {
  const { record, job } = params
  const usage = job.usage

  if (isNil(usage) || isNil(usage.costUsd)) {
    return record
  }

  const actual = usage.usesEstimatedCost ? record.cost.estimatedUsd : usage.costUsd
  let isBilled: boolean | null = null

  if (!isNil(actual)) {
    isBilled = actual > 0
  }

  return {
    ...record,
    cost: {
      ...record.cost,
      actualUsd: actual,
      isByok: usage.isByok ?? null,
      billed: isBilled,
      pricingVersion: PRICING_VERSION,
    },
  }
}
