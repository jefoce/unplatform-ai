import 'server-only'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import type { UpaiJob } from '@/core/protocol/upai'
import { toolMaxWaitMs } from '@/core/tools/tool-types'
import { TERMINAL_STATUSES } from '@/core/types'

import { recordHealthFromError, recordHealthOk } from '../health/endpoint-health'
import { protocolError } from '../providers/custom/errors'
import { pollRemoteJob } from '../providers/custom/job-client'
import { cancelToolJob, readToolJob, type ToolJobRef } from '../providers/custom/tool-jobs'

const TOOL_POLL_INTERVAL_MS = 2_000

interface WaitForToolJobParams extends ToolJobRef {
  signal: AbortSignal
  onPoll?: (job: UpaiJob) => void
}

/**
 * Reads one remote tool job until it finishes or reaches its role deadline.
 */
export async function waitForToolJob(params: WaitForToolJobParams): Promise<UpaiJob> {
  const { endpoint, jobId, role, signal, onPoll } = params

  return pollRemoteJob({
    read: () => {
      return readToolJob(params, signal)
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
      await cancelToolJob({ endpoint, role, jobId })

      if (!isNil(lastRetryable)) {
        throw lastRetryable
      }

      throw protocolError('Tool job did not finish in time')
    },
  })
}
