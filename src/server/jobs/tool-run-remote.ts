import 'server-only'

import { isNil } from 'lodash-es'

import { FETCH_TIMEOUTS } from '@/core/constants'
import { messageOf } from '@/core/errors'
import { isOneOf } from '@/core/guards'
import { UpaiCreatedJobSchema } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ToolRecord, ToolRecordOutput } from '@/core/schemas/tool-record'
import {
  isVideoToolRole,
  TOOL_ACTIVE_STATUSES,
  type ToolCancelledReason,
  toolCancelledReasonOf,
  type ToolStatus,
} from '@/core/tools/tool-types'

import { isCustomEndpointMockMode } from '../config/mock-mode'
import { getEndpoint } from '../providers/custom/endpoint-source'
import { jobFailureError, protocolError } from '../providers/custom/errors'
import { requestHeaders, requestJson } from '../providers/custom/http'
import { cancelRemoteJobQuietly } from '../providers/custom/job-client'
import { loadTool, updateTool } from '../repos/tools'
import { instanceLimiter } from '../services/instance-limiter'
import { maskWireFor, mockMaskRunOutputs, saveMaskRunResult } from '../tools/mask/run'
import { sourceReferenceFor } from '../tools/source-ref'
import { toolBody, toolJobPaths } from './tool-job-payload'
import type { ToolOutcome } from './tool-queue'
import { completeSaving } from './tool-reconcile'
import { createToolProgressWriter } from './tool-remote-progress'
import { outputsOf } from './tool-run-outputs'
import { waitForToolJob } from './tool-run-poll'

function isMockMaskRun(record: ToolRecord): boolean {
  return isCustomEndpointMockMode() && record.role === 'inpaint'
}

/**
 * Stand-in output for a mock tool run, a remote URL keeps the save check remote.
 */
function mockToolOutputs(record: ToolRecord): ToolRecordOutput[] {
  const isVideo = isVideoToolRole(record.role)
  const kind = isVideo ? 'video' : 'image'
  const ext = isVideo ? 'mp4' : 'png'

  return [
    {
      index: 0,
      kind,
      file: `https://mock.invalid/${record.id}/output.${ext}`,
      role: 'primary',
    },
  ]
}

async function completeMockToolRun(record: ToolRecord): Promise<void> {
  await updateTool(record.id, (current) => {
    if (!isOneOf(TOOL_ACTIVE_STATUSES, current.status)) {
      return null
    }

    return { ...current, status: 'saving', progress: 100, outputs: mockToolOutputs(current) }
  })

  await completeSaving(record.id)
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

interface SetStatusParams {
  id: string
  status: ToolStatus
  error?: string
  reason?: ToolCancelledReason
}

async function setStatus(params: SetStatusParams): Promise<void> {
  const { id, status, error, reason } = params

  await updateTool(id, (record) => {
    return { ...record, status, error, reason }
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
    await setStatus({
      id: record.id,
      status: 'cancelled',
      reason: toolCancelledReasonOf(signal.reason),
    })

    return
  }

  const writeProgress = createToolProgressWriter(record.id)

  const job = await waitForToolJob({
    endpoint,
    jobId,
    paths: toolJobPaths(record.role),
    role: record.role,
    signal,
    onPoll: writeProgress,
  })

  if (job.status === 'cancelled') {
    await setStatus({
      id: record.id,
      status: 'cancelled',
      reason: toolCancelledReasonOf(signal.reason),
    })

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

async function completeMockMaskRun(record: ToolRecord, signal: AbortSignal): Promise<void> {
  const outputs = await mockMaskRunOutputs(record, signal)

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
 * Runs the mock mask path and turns an abort into a cancelled status.
 */
async function settleMockMaskRun(record: ToolRecord, signal: AbortSignal): Promise<void> {
  try {
    await completeMockMaskRun(record, signal)
  } catch (error) {
    if (!signal.aborted) {
      throw error
    }

    await setStatus({
      id: record.id,
      status: 'cancelled',
      reason: toolCancelledReasonOf(signal.reason),
    })
  }
}

/**
 * Moves an active record to running, or returns null once it is no longer active.
 */
async function markRunning(record: ToolRecord, signal: AbortSignal): Promise<ToolRecord | null> {
  return updateTool(record.id, (current) => {
    if (signal.aborted || !isOneOf(TOOL_ACTIVE_STATUSES, current.status)) {
      return null
    }

    return { ...current, status: 'running', error: undefined }
  })
}

/**
 * Runs the provider job and records the cancelled or failed outcome.
 */
async function runRemoteJob(params: ToolJobParams): Promise<void> {
  const { record, endpoint, signal } = params

  try {
    await runJob({ record, endpoint, signal })
  } catch (error) {
    if (signal.aborted) {
      await cancelRun(record.id, endpoint)
      await setStatus({
        id: record.id,
        status: 'cancelled',
        reason: toolCancelledReasonOf(signal.reason),
      })

      return
    }

    await setStatus({ id: record.id, status: 'failed', error: messageOf(error, 'Tool failed') })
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
    await settleMockMaskRun(record, signal)

    return 'done'
  }

  if (isCustomEndpointMockMode()) {
    await completeMockToolRun(record)

    return 'done'
  }

  const endpoint = await toolEndpoint(record)

  if (isNil(endpoint)) {
    await setStatus({ id, status: 'failed', error: 'Tool endpoint is not available' })

    return 'done'
  }

  if (signal.aborted) {
    await setStatus({ id, status: 'cancelled', reason: toolCancelledReasonOf(signal.reason) })

    return 'done'
  }

  const running = await markRunning(record, signal)

  if (isNil(running)) {
    return 'done'
  }

  await runRemoteJob({ record: running, endpoint, signal })

  return 'done'
}
