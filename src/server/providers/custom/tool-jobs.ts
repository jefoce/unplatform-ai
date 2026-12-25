import 'server-only'

import { FETCH_TIMEOUTS } from '@/core/constants'
import { type UpaiJob, UpaiJobSchema } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { ToolRole } from '@/core/tools/tool-types'

import type { UpaiToolBody } from './body'
import { protocolError } from './errors'
import { requestHeaders, requestJson } from './http'
import { cancelRemoteJobQuietly } from './job-client'
import { toolJobPaths } from './job-paths'
import { submitCustomJob } from './submit-job'

interface SubmitToolJobParams {
  endpoint: CustomEndpoint
  role: ToolRole
  body: UpaiToolBody
  signal: AbortSignal
  onSend: () => void
}

/**
 * Creates one tool job and returns its id.
 */
export async function submitToolJob(params: SubmitToolJobParams): Promise<string> {
  const { endpoint, role, body, signal, onSend } = params
  const path = toolJobPaths(role).submit
  const job = await submitCustomJob({ endpoint, path, body, signal, onSend })

  return job.id
}

export interface ToolJobRef {
  endpoint: CustomEndpoint
  role: ToolRole
  jobId: string
}

export async function readToolJob(job: ToolJobRef, signal: AbortSignal): Promise<UpaiJob> {
  const { endpoint, role, jobId } = job

  const payload = await requestJson({
    endpoint,
    path: toolJobPaths(role).read(jobId),
    init: { headers: requestHeaders(false), signal },
    timeoutMs: FETCH_TIMEOUTS.poll,
    phase: 'after_submit',
  })

  const parsed = UpaiJobSchema.safeParse(payload)

  if (!parsed.success) {
    throw protocolError('Invalid tool job response')
  }

  return parsed.data
}

/**
 * True only after the provider confirmed the cancel. Never throws.
 */
export function cancelToolJob(job: ToolJobRef, timeoutMs?: number): Promise<boolean> {
  const { endpoint, role, jobId } = job

  return cancelRemoteJobQuietly({ endpoint, path: toolJobPaths(role).cancel(jobId), timeoutMs })
}
