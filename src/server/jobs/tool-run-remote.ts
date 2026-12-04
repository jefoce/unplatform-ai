import 'server-only'

import { isNil } from 'lodash-es'

import { CUSTOM_IMAGE_MAX_WAIT_MS, FETCH_TIMEOUTS } from '@/core/constants'
import { messageOf } from '@/core/errors'
import { isOneOf } from '@/core/guards'
import { UpaiCreatedJobSchema, type UpaiJob, UpaiJobSchema } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ToolRecord } from '@/core/schemas/tool-record'
import { TOOL_ACTIVE_STATUSES, type ToolStatus } from '@/core/tools/tool-types'
import { TERMINAL_STATUSES } from '@/core/types'

import { isCustomEndpointMockMode } from '../config/mock-mode'
import { getEndpoint } from '../providers/custom/endpoint-source'
import { jobFailureError, protocolError } from '../providers/custom/errors'
import { requestHeaders, requestJson } from '../providers/custom/http'
import { cancelRemoteJobQuietly, pollRemoteJob } from '../providers/custom/job-client'
import { loadTool, updateTool } from '../repos/tools'
import { recordHealthFromError, recordHealthOk } from '../services/endpoint-health'
import { instanceLimiter } from '../services/instance-limiter'
import { maskWireFor, mockMaskRunOutputs, saveMaskRunResult } from '../tools/mask/run'
import { sourceReferenceFor } from '../tools/source-ref'
import { toolBody, type ToolJobPaths, toolJobPaths } from './tool-job-payload'
import type { ToolOutcome } from './tool-queue'
import { completeSaving } from './tool-reconcile'
import { createToolProgressWriter } from './tool-remote-progress'
import { outputsOf } from './tool-run-outputs'

const TOOL_POLL_INTERVAL_MS = 2_000

function isMockMaskRun(record: ToolRecord): boolean {
  return isCustomEndpointMockMode() && record.role === 'inpaint'
}

async function toolEndpoint(record: ToolRecord): Promise<CustomEndpoint | null> {
  const endpointId = record.binding?.endpointId

  if (isNil(endpointId)) {
    return null
  }

  return getEndpoint(endpointId)
}

interface ToolJobParams {
  record: ToolRecord
  endpoint: CustomEndpoint
  signal: AbortSignal
}

interface PollParams {
  endpoint: CustomEndpoint
  jobId: string
  paths: ToolJobPaths
  signal: AbortSignal
}

async function cancelRun(id: string, endpoint: CustomEndpoint): Promise<void> {
  const current = await loadTool(id)
  const jobId = current?.sessionId

  if (isNil(current) || isNil(jobId)) {
    return
  }

  await cancelRemoteJobQuietly({
    endpoint,
    path: toolJobPaths(current.role).cancel(jobId),
  })
}

async function submitJob(params: ToolJobParams): Promise<string> {
  const { record, endpoint, signal } = params
  const binding = record.binding

  if (isNil(binding)) {
    throw protocolError('Tool has no binding')
  }

  const paths = toolJobPaths(record.role)

  const [masks, source] = await Promise.all([
    maskWireFor({ record, endpoint, signal }),
    sourceReferenceFor({ record, endpoint, signal }),
  ])

  const body = toolBody({ record, modelId: binding.modelId, source, masks })
  const limiter = instanceLimiter(endpoint.id)

  const payload = await limiter.run(() => {
    return requestJson({
      endpoint,
      path: paths.submit,
      init: {
        method: 'POST',
        headers: requestHeaders(true),
        body: JSON.stringify(body),
      },
      timeoutMs: FETCH_TIMEOUTS.submit,
    })
  })

  const parsed = UpaiCreatedJobSchema.safeParse(payload)

  if (!parsed.success) {
    throw protocolError('Invalid tool job response')
  }

  return parsed.data.id
}

async function readJob(params: PollParams): Promise<UpaiJob> {
  const { endpoint, jobId, paths, signal } = params

  const payload = await requestJson({
    endpoint,
    path: paths.read(jobId),
    init: { headers: requestHeaders(false), signal },
    timeoutMs: FETCH_TIMEOUTS.poll,
  })

  const parsed = UpaiJobSchema.safeParse(payload)

  if (!parsed.success) {
    throw protocolError('Invalid tool job response')
  }

  return parsed.data
}

async function waitForJob(params: PollParams, recordId: string): Promise<UpaiJob> {
  const { endpoint, signal } = params
  const writeProgress = createToolProgressWriter(recordId)

  return pollRemoteJob({
    read: () => {
      return readJob(params)
    },
    isDone: (job) => {
      return isOneOf(TERMINAL_STATUSES, job.status)
    },
    deadline: Date.now() + CUSTOM_IMAGE_MAX_WAIT_MS,
    intervalMs: TOOL_POLL_INTERVAL_MS,
    signal,
    onOk: (job) => {
      recordHealthOk(endpoint.id)
      writeProgress(job)
    },
    onError: (error) => {
      recordHealthFromError({
        endpointId: endpoint.id,
        error,
        source: 'job',
        isJobRunning: true,
      })
    },
    onTimeout: (lastRetryable) => {
      if (!isNil(lastRetryable)) {
        throw lastRetryable
      }

      throw protocolError('Tool job did not finish in time')
    },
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

  if (signal.aborted) {
    await cancelRun(record.id, endpoint)
    await setStatus({ id: record.id, status: 'cancelled' })

    return
  }

  const job = await waitForJob(
    { endpoint, jobId, paths: toolJobPaths(record.role), signal },
    record.id,
  )

  if (job.status === 'cancelled') {
    await setStatus({ id: record.id, status: 'cancelled' })

    return
  }

  if (job.status !== 'completed') {
    throw jobFailureError(job)
  }

  if (record.role === 'inpaint') {
    const url = job.urls?.[0]

    if (isNil(url)) {
      throw protocolError('Tool job returned no image')
    }

    await saveMaskRunResult({ record, endpoint, url, signal })
  }

  const saving = await updateTool(record.id, (current) => {
    if (!isOneOf(TOOL_ACTIVE_STATUSES, current.status)) {
      return null
    }

    return {
      ...current,
      status: 'saving',
      progress: 100,
      outputs: outputsOf(job, record.role),
      cost: { ...current.cost, actualUsd: job.usage.cost },
    }
  })

  if (!isNil(saving)) {
    await completeSaving(record.id)
  }
}

async function completeMockMaskRun(record: ToolRecord): Promise<void> {
  const outputs = await mockMaskRunOutputs(record)

  const saving = await updateTool(record.id, (current) => {
    if (!isOneOf(TOOL_ACTIVE_STATUSES, current.status)) {
      return null
    }

    return { ...current, status: 'saving', progress: 100, outputs }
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

  if (isMockMaskRun(record)) {
    await completeMockMaskRun(record)

    return 'done'
  }

  const endpoint = await toolEndpoint(record)

  if (isNil(endpoint)) {
    await setStatus({ id, status: 'failed', error: 'Tool endpoint is not available' })

    return 'done'
  }

  if (signal.aborted) {
    await setStatus({ id, status: 'cancelled' })

    return 'done'
  }

  const running = await updateTool(id, (current) => {
    if (signal.aborted || !isOneOf(TOOL_ACTIVE_STATUSES, current.status)) {
      return null
    }

    return { ...current, status: 'running', error: undefined }
  })

  if (isNil(running)) {
    return 'done'
  }

  try {
    await runJob({ record: running, endpoint, signal })
  } catch (error) {
    if (signal.aborted) {
      await cancelRun(id, endpoint)
      await setStatus({ id, status: 'cancelled' })

      return 'done'
    }

    await setStatus({ id, status: 'failed', error: messageOf(error, 'Tool failed') })
  }

  return 'done'
}
