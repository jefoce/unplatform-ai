import 'server-only'

import { FETCH_TIMEOUTS } from '@/core/constants'
import { type UpaiCreatedJob, UpaiCreatedJobSchema } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

import { instanceSubmitLimiter } from '../../health/instance-limiter'
import { endpointQueueKey } from './endpoint-source'
import { chargedUnknownError } from './errors'
import { requestHeaders, requestJson } from './http'

interface SubmitCustomJobParams {
  endpoint: CustomEndpoint
  path: string
  body: object

  /** Stops a request that still waits for a slot. A sent request always runs to its job id. */
  signal?: AbortSignal

  /** Called right before the request leaves. */
  onSend?: () => void
}

/**
 * The only way to create a job on a custom endpoint.
 * Every family and every endpoint of one pack instance shares its submit slots.
 */
export async function submitCustomJob(params: SubmitCustomJobParams): Promise<UpaiCreatedJob> {
  const { endpoint, path, body, signal, onSend } = params
  const limiter = instanceSubmitLimiter(endpointQueueKey(endpoint))

  const payload = await limiter.run(() => {
    onSend?.()

    return requestJson({
      endpoint,
      path,
      init: {
        method: 'POST',
        headers: requestHeaders(true),
        body: JSON.stringify(body),
      },
      timeoutMs: FETCH_TIMEOUTS.submit,
      phase: 'after_submit',
    })
  }, signal)

  const parsed = UpaiCreatedJobSchema.safeParse(payload)

  if (!parsed.success) {
    throw chargedUnknownError('Invalid submit response')
  }

  return parsed.data
}
