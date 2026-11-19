import 'server-only'

import { setTimeout as delay } from 'node:timers/promises'

import { isNil } from 'lodash-es'

import { CUSTOM_IMAGE_MAX_WAIT_MS, FETCH_TIMEOUTS } from '@/core/constants'
import { messageOf } from '@/core/errors'
import { isOneOf } from '@/core/guards'
import { MEDIA_KINDS, type MediaKind } from '@/core/media/media-types'
import { UpaiCreatedJobSchema, type UpaiJob, UpaiJobSchema } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ToolOutput, ToolRecord } from '@/core/schemas/tool-record'
import type { ToolStatus } from '@/core/tools/tool-types'

import { getEndpoint } from '../providers/custom/endpoint-source'
import { jobFailureError, protocolError } from '../providers/custom/errors'
import { requestHeaders, requestJson } from '../providers/custom/http'
import { ProviderError } from '../providers/provider-error'
import { loadTool, updateTool } from '../repos/tools'
import { recordHealthFromError, recordHealthOk } from '../services/endpoint-health'
import type { ToolOutcome } from './tool-queue'
import { completeSaving } from './tool-reconcile'

const TOOL_JOBS_PATH = '/api/v1/tools/jobs'

const TOOL_POLL_INTERVAL_MS = 2_000

const FINAL_JOB_STATUSES = ['completed', 'failed', 'cancelled', 'expired'] as const

const RETRY_KINDS = ['timeout', 'rate_limit', 'server'] as const

interface ToolJobParams {
  record: ToolRecord
  endpoint: CustomEndpoint
  signal: AbortSignal
}

interface PollParams {
  endpoint: CustomEndpoint
  jobId: string
  signal: AbortSignal
}

function isRetryable(error: unknown): boolean {
  if (!(error instanceof ProviderError)) {
    return false
  }

  return isOneOf(RETRY_KINDS, error.kind)
}

async function submitJob(params: ToolJobParams): Promise<string> {
  const { record, endpoint, signal } = params
  const binding = record.binding

  if (isNil(binding)) {
    throw protocolError('Tool has no binding')
  }

  const payload = await requestJson({
    endpoint,
    path: TOOL_JOBS_PATH,
    init: {
      method: 'POST',
      headers: requestHeaders(true),
      body: JSON.stringify({
        model: binding.modelId,
        inputs: record.inputs,
        source: record.source,
      }),
      signal,
    },
    timeoutMs: FETCH_TIMEOUTS.submit,
  })

  const parsed = UpaiCreatedJobSchema.safeParse(payload)

  if (!parsed.success) {
    throw protocolError('Invalid tool job response')
  }

  return parsed.data.id
}

async function readJob(params: PollParams): Promise<UpaiJob> {
  const { endpoint, jobId, signal } = params

  const payload = await requestJson({
    endpoint,
    path: `${TOOL_JOBS_PATH}/${encodeURIComponent(jobId)}`,
    init: { headers: requestHeaders(false), signal },
    timeoutMs: FETCH_TIMEOUTS.poll,
  })

  const parsed = UpaiJobSchema.safeParse(payload)

  if (!parsed.success) {
    throw protocolError('Invalid tool job response')
  }

  return parsed.data
}

async function waitForJob(params: PollParams): Promise<UpaiJob> {
  const { endpoint, signal } = params
  const deadline = Date.now() + CUSTOM_IMAGE_MAX_WAIT_MS

  while (!signal.aborted) {
    try {
      const job = await readJob(params)

      recordHealthOk(endpoint.id)

      if (isOneOf(FINAL_JOB_STATUSES, job.status)) {
        return job
      }
    } catch (error) {
      recordHealthFromError({
        endpointId: endpoint.id,
        error,
        source: 'job',
        isJobRunning: true,
      })

      if (!isRetryable(error)) {
        throw error
      }
    }

    if (Date.now() >= deadline) {
      throw protocolError('Tool job did not finish in time')
    }

    await delay(TOOL_POLL_INTERVAL_MS)
  }

  throw new Error('Tool job was cancelled')
}

function kindOf(job: UpaiJob): MediaKind {
  if (isOneOf(MEDIA_KINDS, job.kind)) {
    return job.kind
  }

  return 'image'
}

function outputsOf(record: ToolRecord, job: UpaiJob): ToolOutput[] {
  const kind = kindOf(job)

  return (job.urls ?? []).map((file, index) => {
    const isExtraMattingOutput = record.role === 'remove_background' && index > 0
    const role = isExtraMattingOutput ? 'mask' : 'primary'

    return { index, kind, file, role }
  })
}

interface SetStatusParams {
  id: string
  status: ToolStatus
  error?: string
}

async function setStatus(params: SetStatusParams): Promise<void> {
  const { id, status, error } = params

  await updateTool(id, (record) => {
    return { ...record, status, error }
  })
}

async function runJob(params: ToolJobParams): Promise<void> {
  const { record, endpoint, signal } = params
  const jobId = record.sessionId ?? (await submitJob(params))

  if (isNil(record.sessionId)) {
    await updateTool(record.id, (current) => {
      return { ...current, sessionId: jobId }
    })
  }

  const job = await waitForJob({ endpoint, jobId, signal })

  if (job.status === 'cancelled') {
    await setStatus({ id: record.id, status: 'cancelled' })

    return
  }

  if (job.status !== 'completed') {
    throw jobFailureError(job)
  }

  const saving = await updateTool(record.id, (current) => {
    return {
      ...current,
      status: 'saving',
      progress: 100,
      outputs: outputsOf(record, job),
      cost: { ...current.cost, actualUsd: job.usage.cost },
    }
  })

  if (!isNil(saving)) {
    await completeSaving(record.id)
  }
}

/**
 * Submits a custom tool job, or resumes polling one left by the last process.
 */
export async function runRemoteTool(id: string, signal: AbortSignal): Promise<ToolOutcome> {
  const record = await loadTool(id)

  if (isNil(record) || record.engine !== 'custom') {
    return 'done'
  }

  if (record.status === 'saving') {
    await completeSaving(id)

    return 'done'
  }

  const endpointId = record.binding?.endpointId

  if (isNil(endpointId)) {
    await setStatus({ id, status: 'failed', error: 'Tool endpoint is not available' })

    return 'done'
  }

  const endpoint = await getEndpoint(endpointId)

  if (isNil(endpoint)) {
    await setStatus({ id, status: 'failed', error: 'Tool endpoint is not available' })

    return 'done'
  }

  const running = await updateTool(id, (current) => {
    return { ...current, status: 'running', error: undefined }
  })

  if (isNil(running)) {
    return 'done'
  }

  try {
    await runJob({ record: running, endpoint, signal })
  } catch (error) {
    if (signal.aborted) {
      await setStatus({ id, status: 'cancelled' })

      return 'done'
    }

    await setStatus({ id, status: 'failed', error: messageOf(error, 'Tool failed') })
  }

  return 'done'
}
