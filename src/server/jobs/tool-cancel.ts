import 'server-only'

import { isNil } from 'lodash-es'

import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import { isRecordSource, type ToolRecord } from '@/core/schemas/tool-record'

import { isCustomEndpointMockMode } from '../config/mock-mode'
import { globalState } from '../global-state'
import { cancelRemoteJobQuietly } from '../providers/custom/job-client'
import { toolJobPaths } from './tool-job-payload'
import { recordEndpoint } from './tool-record-endpoint'

interface ProviderCancelEntry {
  jobId: string
  promise: Promise<boolean>
}

const pendingProviderCancels = globalState<Map<string, ProviderCancelEntry>>(
  'toolProviderCancel',
  () => {
    return new Map()
  },
)

/**
 * True when a tool record belongs to a deleted record or version.
 */
export function isToolOwnedByRecord(record: ToolRecord, recordId: string): boolean {
  if (record.savedAs === recordId) {
    return true
  }

  return isRecordSource(record.source) && record.source.recordId === recordId
}

/**
 * True when the provider still runs a paid job that needs an explicit cancel.
 * Local engines, mock endpoints and local save or download phases need no provider call.
 */
function skipsProviderCancel(record: ToolRecord): boolean {
  if (record.engine !== 'custom' || isCustomEndpointMockMode()) {
    return true
  }

  if (record.status === 'saving' || record.status === 'downloading') {
    return true
  }

  if (isNil(record.sessionId)) {
    return record.status === 'queued' || record.status === 'waiting'
  }

  return false
}

export interface RequestProviderCancelParams {
  record: ToolRecord
  endpoint?: CustomEndpoint | null
  timeoutMs?: number
  isRetry?: boolean
}

/**
 * Ask the remote provider to cancel. True only after a 2xx cancel response.
 * A missing job id or a run still submitting cannot be acknowledged.
 */
export function requestProviderCancel(params: RequestProviderCancelParams): Promise<boolean> {
  const { record, isRetry = false } = params

  if (skipsProviderCancel(record)) {
    return Promise.resolve(true)
  }

  const jobId = record.sessionId

  if (isNil(jobId)) {
    return Promise.resolve(false)
  }

  const existing = pendingProviderCancels.get(record.id)

  if (!isRetry && !isNil(existing) && existing.jobId === jobId) {
    return existing.promise
  }

  const promise = performProviderCancel(params, jobId).catch(() => {
    return false
  })

  pendingProviderCancels.set(record.id, { jobId, promise })

  return promise
}

async function performProviderCancel(
  params: RequestProviderCancelParams,
  jobId: string,
): Promise<boolean> {
  const { record, endpoint, timeoutMs } = params
  let target = endpoint

  if (isNil(target)) {
    target = await recordEndpoint(record)
  }

  if (isNil(target)) {
    return false
  }

  return cancelRemoteJobQuietly({
    endpoint: target,
    path: toolJobPaths(record.role).cancel(jobId),
    timeoutMs,
  })
}

/**
 * Drops the remembered provider cancel for a deleted record.
 */
export function forgetProviderCancel(id: string): void {
  pendingProviderCancels.delete(id)
}
