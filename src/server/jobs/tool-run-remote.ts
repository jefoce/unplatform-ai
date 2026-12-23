/* eslint-disable max-lines -- remote tool runner keeps submit, poll and mock paths together */
import 'server-only'

import { isNil } from 'lodash-es'

import { FETCH_TIMEOUTS, TOOL_CANCEL_WAIT_MS } from '@/core/constants'
import { messageOf } from '@/core/errors'
import { isOneOf } from '@/core/guards'
import { UpaiCreatedJobSchema } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ToolRecord, ToolRecordOutput } from '@/core/schemas/tool-record'
import {
  isVideoToolRole,
  TOOL_ACTIVE_STATUSES,
  toolCancelledReasonOf,
} from '@/core/tools/tool-types'

import { isCustomEndpointMockMode } from '../config/mock-mode'
import { instanceLimiter } from '../health/instance-limiter'
import { chargedUnknownError, jobFailureError, protocolError } from '../providers/custom/errors'
import { requestHeaders, requestJson } from '../providers/custom/http'
import { getMockToolError } from '../providers/mock/custom-mock'
import { loadTool, updateTool } from '../repos/tools'
import { secretsReady } from '../secrets'
import { maskWireFor, mockMaskRunOutputs, saveMaskRunResult } from '../tools/mask/run'
import { sourceReferenceFor } from '../tools/source-ref'
import { outputsOf } from '../tools/tool-run-outputs'
import { requestProviderCancel } from './tool-cancel'
import { toolBody, toolJobPaths } from './tool-job-payload'
import type { ToolOutcome } from './tool-queue-types'
import { completeSaving } from './tool-reconcile'
import { recordEndpoint } from './tool-record-endpoint'
import { createToolProgressWriter } from './tool-remote-progress'
import { waitForToolJob } from './tool-run-poll'
import { markToolCancelled, markToolCancelUnconfirmed, setStatus } from './tool-status-store'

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
  const message = getMockToolError()

  if (!isNil(message)) {
    await setStatus({ id: record.id, status: 'failed', error: message })

    return
  }

  await updateTool(record.id, (current) => {
    if (!isOneOf(TOOL_ACTIVE_STATUSES, current.status)) {
      return null
    }

    return { ...current, status: 'saving', progress: 100, outputs: mockToolOutputs(current) }
  })

  await completeSaving(record.id)
}

interface ToolJobParams {
  record: ToolRecord
  endpoint: CustomEndpoint
  signal: AbortSignal
}

async function cancelRun(id: string, endpoint: CustomEndpoint): Promise<boolean> {
  const current = await loadTool(id)

  if (isNil(current)) {
    return true
  }

  return requestProviderCancel({
    record: current,
    endpoint,
    timeoutMs: TOOL_CANCEL_WAIT_MS,
  })
}

interface SettleAbortedRunParams {
  id: string
  endpoint: CustomEndpoint
  signal: AbortSignal
}

async function settleAbortedRun(params: SettleAbortedRunParams): Promise<void> {
  const { id, endpoint, signal } = params
  const reason = toolCancelledReasonOf(signal.reason)
  const isAcked = await cancelRun(id, endpoint)

  if (isAcked) {
    await markToolCancelled({ id, reason })

    return
  }

  await markToolCancelUnconfirmed({ id, reason })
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
      phase: 'after_submit',
    })
  })

  const parsed = UpaiCreatedJobSchema.safeParse(payload)

  if (!parsed.success) {
    throw chargedUnknownError('Invalid tool job response')
  }

  return parsed.data.id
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
    await settleAbortedRun({ id: record.id, endpoint, signal })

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
    await markToolCancelled({ id: record.id, reason: toolCancelledReasonOf(signal.reason) })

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

    await markToolCancelled({ id: record.id, reason: toolCancelledReasonOf(signal.reason) })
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

    return {
      ...current,
      status: 'running',
      startedAt: new Date().toISOString(),
      error: undefined,
    }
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
      await settleAbortedRun({ id: record.id, endpoint, signal })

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

  await secretsReady()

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

  const endpoint = await recordEndpoint(record)

  if (isNil(endpoint)) {
    await setStatus({ id, status: 'failed', error: 'Tool endpoint is not available' })

    return 'done'
  }

  if (signal.aborted) {
    await settleAbortedRun({ id, endpoint, signal })

    return 'done'
  }

  const running = await markRunning(record, signal)

  if (isNil(running)) {
    return 'done'
  }

  await runRemoteJob({ record: running, endpoint, signal })

  return 'done'
}
