import 'server-only'

import { isNil } from 'lodash-es'

import type { EndpointHealthStatus } from '@/core/endpoints'
import { isNonEmptyString } from '@/core/guards'
import { isUpaiErrorCode, type UpaiError, type UpaiJob } from '@/core/protocol/upai'

import { ProviderError, type ProviderErrorKind } from '../provider-error'

interface CustomErrorParams {
  kind: ProviderErrorKind
  status: number
  code: string | null
  message: string
}

/**
 * Whether the request started before any job was submitted or after it.
 */
export type CustomRequestPhase = 'before_submit' | 'after_submit'

export function upaiMessage(code: string, message: string): string {
  return `upai:${code}: ${message}`
}

export interface NormalizedUpaiError {
  code: string
  message: string
}

/** An unknown wire code maps to `internal` and keeps the raw code in the text. */
export function normalizeUpaiError(error: UpaiError): NormalizedUpaiError {
  const field = error.details.field
  let suffix = ''

  if (isNonEmptyString(field)) {
    suffix = ` details.field=${field}`
  }

  if (isUpaiErrorCode(error.code)) {
    return { code: error.code, message: `${upaiMessage(error.code, error.message)}${suffix}` }
  }

  return {
    code: 'internal',
    message: `${upaiMessage('internal', `${error.code}: ${error.message}`)}${suffix}`,
  }
}

export function customError(params: CustomErrorParams): ProviderError {
  const { kind, status, code, message } = params

  return new ProviderError({
    providerId: 'custom',
    kind,
    message,
    storedMessage: message,
    status,
    code,
    displayText: message,
  })
}

/** Health state from the last failed request, so a poll marks the endpoint. */
export function healthStateOf(error: ProviderError): EndpointHealthStatus {
  if (error.status === 401) {
    return 'unauthorized'
  }

  if (error.status === 403) {
    return 'forbidden'
  }

  if (error.code === 'protocol') {
    return 'protocol'
  }

  return 'unreachable'
}

export function networkError(
  error: unknown,
  phase: CustomRequestPhase = 'before_submit',
): ProviderError {
  const isTimeout =
    error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')

  if (isTimeout && phase === 'after_submit') {
    return timeoutError('Request timed out')
  }

  let code = 'comfy_unavailable'
  let detail = 'Endpoint unreachable'

  if (isTimeout) {
    code = 'timeout'
    detail = 'Request timed out'
  }

  return customError({
    kind: 'server',
    status: 0,
    code,
    message: `upai:${code}: ${detail}`,
  })
}

export function protocolError(detail: string): ProviderError {
  return customError({
    kind: 'server',
    status: 0,
    code: 'protocol',
    message: `upai:internal: ${detail}`,
  })
}

/**
 * A 2xx submit whose body cannot be parsed.
 * The provider may already have billed it, so it is never retried automatically.
 */
export function chargedUnknownError(detail: string): ProviderError {
  return customError({
    kind: 'charged_unknown',
    status: 0,
    code: 'protocol',
    message: `upai:internal: ${detail}`,
  })
}

export function endpointRemovedError(): ProviderError {
  return customError({
    kind: 'server',
    status: 0,
    code: 'endpoint_removed',
    message: 'upai:endpoint_removed: Endpoint removed',
  })
}

export function jobFailureError(job: UpaiJob): ProviderError {
  let detail = `Job ${job.status}`

  if (isNonEmptyString(job.error)) {
    detail = job.error
  }

  return customError({
    kind: 'server',
    status: 0,
    code: 'job_failed',
    message: `upai:job_failed: ${detail}`,
  })
}

/** Raw text of a caught value, for one failed image item. */
export function errorDetail(error: unknown): string {
  if (error instanceof ProviderError) {
    return error.storedMessage
  }

  if (error instanceof Error && !isNil(error.message)) {
    return error.message
  }

  return 'Image fetch failed'
}

export function timeoutError(detail = 'Image job did not finish'): ProviderError {
  return customError({
    kind: 'timeout',
    status: 0,
    code: 'timeout',
    message: `upai:timeout: ${detail}`,
  })
}
