import 'server-only'

import { setTimeout as delay } from 'node:timers/promises'

import { isNil } from 'lodash-es'

import { FETCH_TIMEOUTS } from '@/core/constants'
import { isOneOf } from '@/core/guards'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

import { ProviderError } from '../provider-error'
import { customRequest, providerErrorFromResponse, requestHeaders } from './http'

const RETRYABLE_JOB_KINDS = ['timeout', 'rate_limit', 'server'] as const

export function isRetryableJobError(error: unknown): boolean {
  if (!(error instanceof ProviderError)) {
    return false
  }

  return isOneOf(RETRYABLE_JOB_KINDS, error.kind)
}

export interface CancelRemoteJobParams {
  endpoint: CustomEndpoint
  path: string
}

/**
 * Best-effort cancel of one remote job. Never throws.
 */
export async function cancelRemoteJobQuietly(params: CancelRemoteJobParams): Promise<void> {
  const { endpoint, path } = params

  await customRequest({
    endpoint,
    path,
    init: { method: 'POST', headers: requestHeaders(false) },
    timeoutMs: FETCH_TIMEOUTS.poll,
  })
    .then(async (res) => {
      if (!res.ok) {
        throw await providerErrorFromResponse(res)
      }

      return null
    })
    .catch(() => {
      return null
    })
}

export interface PollRemoteJobParams<T> {
  read: () => Promise<T>
  isDone: (value: T) => boolean
  deadline: number
  intervalMs: number
  signal?: AbortSignal
  beforeRead?: () => void
  onOk: (value: T) => void
  onError: (error: unknown) => void
  onFatal?: (error: unknown) => Promise<void>
  onTimeout: (lastRetryable: unknown) => Promise<T> | T
}

/**
 * Reads one remote job until it finishes, a fatal error, or the deadline.
 * Retryable kinds keep polling until the deadline.
 */
export async function pollRemoteJob<T>(params: PollRemoteJobParams<T>): Promise<T> {
  const { read, isDone, deadline, intervalMs, signal, beforeRead, onOk, onError } = params
  let lastRetryable: unknown = null

  while (isNil(signal) || !signal.aborted) {
    beforeRead?.()

    try {
      const value = await read()

      onOk(value)

      if (isDone(value)) {
        return value
      }
    } catch (error) {
      onError(error)

      if (!isRetryableJobError(error)) {
        await params.onFatal?.(error)

        throw error
      }

      lastRetryable = error
    }

    if (Date.now() >= deadline) {
      return await params.onTimeout(lastRetryable)
    }

    await delay(intervalMs)
  }

  throw new Error('Remote job was cancelled')
}
