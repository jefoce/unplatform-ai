import 'server-only'

import { isNil } from 'lodash-es'

import {
  CUSTOM_IMAGE_MAX_WAIT_MS,
  CUSTOM_VIDEO_MAX_WAIT_MS,
  FETCH_TIMEOUTS,
} from '@/core/constants'
import { isOneOf } from '@/core/guards'
import { type UpaiJob, UpaiJobSchema } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import { isVideoToolRole, type ToolRole } from '@/core/tools/tool-types'
import { TERMINAL_STATUSES } from '@/core/types'

import { protocolError } from '../providers/custom/errors'
import { requestHeaders, requestJson } from '../providers/custom/http'
import { cancelRemoteJobQuietly, pollRemoteJob } from '../providers/custom/job-client'
import { recordHealthFromError, recordHealthOk } from '../services/endpoint-health'
import type { ToolJobPaths } from './tool-job-payload'

const TOOL_POLL_INTERVAL_MS = 2_000

interface PollParams {
  endpoint: CustomEndpoint
  jobId: string
  paths: ToolJobPaths
  signal: AbortSignal
}

function toolMaxWaitMs(role: ToolRole): number {
  if (isVideoToolRole(role)) {
    return CUSTOM_VIDEO_MAX_WAIT_MS
  }

  return CUSTOM_IMAGE_MAX_WAIT_MS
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

interface WaitForToolJobParams extends PollParams {
  role: ToolRole
  onPoll?: (job: UpaiJob) => void
}

/**
 * Reads one remote tool job until it finishes or reaches its role deadline.
 */
export async function waitForToolJob(params: WaitForToolJobParams): Promise<UpaiJob> {
  const { endpoint, jobId, paths, role, signal, onPoll } = params

  return pollRemoteJob({
    read: () => {
      return readJob(params)
    },
    isDone: (job) => {
      return isOneOf(TERMINAL_STATUSES, job.status)
    },
    deadline: Date.now() + toolMaxWaitMs(role),
    intervalMs: TOOL_POLL_INTERVAL_MS,
    signal,
    onOk: (job) => {
      recordHealthOk(endpoint.id)
      onPoll?.(job)
    },
    onError: (error) => {
      recordHealthFromError({
        endpointId: endpoint.id,
        error,
        source: 'job',
        isJobRunning: true,
      })
    },
    onTimeout: async (lastRetryable) => {
      await cancelRemoteJobQuietly({ endpoint, path: paths.cancel(jobId) })

      if (!isNil(lastRetryable)) {
        throw lastRetryable
      }

      throw protocolError('Tool job did not finish in time')
    },
  })
}
