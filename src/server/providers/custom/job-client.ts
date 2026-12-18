import 'server-only'

import { setTimeout as delay } from 'node:timers/promises'

import { isNil } from 'lodash-es'

import { FETCH_TIMEOUTS } from '@/core/constants'
import { isOneOf } from '@/core/guards'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

import { ProviderError } from '../provider-error'
import { customRequest, requestHeaders } from './http'

const RETRYABLE_JOB_KINDS = ['timeout', 'rate_limit', 'server'] as const

function isRetryableJobError(error: unknown): boolean {
  if (!(error instanceof ProviderError)) {
    return false
  }

  return isOneOf(RETRYABLE_JOB_KINDS, error.kind)
}

export interface CancelRemoteJobParams {
  endpoint: CustomEndpoint
  path: string
  timeoutMs?: number
}

/**
 * Best-effort cancel of one remote job. Never throws.
 * True only after the provider answers with a 2xx cancel response.
 */
export async function cancelRemoteJobQuietly(params: CancelRemoteJobParams): Promise<boolean> {
  const { endpoint, path: requestPath, timeoutMs } = params

  try {
    const res = await customRequest({
      endpoint,
      path: requestPath,
      init: { method: 'POST', headers: requestHeaders(false) },
      timeoutMs: timeoutMs ?? FETCH_TIMEOUTS.poll,
    })

    await res.body?.cancel().catch(() => {})

    return res.ok
  } catch {
    return false
  }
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
