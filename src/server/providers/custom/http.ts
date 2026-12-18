import 'server-only'

import { isNil } from 'lodash-es'

import { FETCH_TIMEOUTS } from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'
import { type UpaiError, UpaiErrorResponseSchema } from '@/core/protocol/upai'
import { CUSTOM_FORBIDDEN_MESSAGE, CUSTOM_QUOTA_MESSAGE } from '@/core/providers/custom-messages'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type { Dict } from '@/core/utility-types'

import { secretsReady } from '../../secrets'
import type { ProviderError, ProviderErrorKind } from '../provider-error'
import { assertMockOnly } from '../real-provider-guard'
import { getEndpointToken } from './endpoint-source'
import {
  customError,
  type CustomRequestPhase,
  networkError,
  normalizeUpaiError,
  protocolError,
} from './errors'
import { readCustomJson } from './read-custom-json'

const STATUS_CODES: Readonly<Partial<Record<number, string>>> = {
  400: 'invalid_request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not_found',
  405: 'method_not_allowed',
  408: 'timeout',
  413: 'too_large',
  422: 'workflow_invalid',
  429: 'queue_full',
  500: 'internal',
  502: 'job_failed',
  503: 'comfy_unavailable',
  504: 'timeout',
}

const STATUS_KINDS: Readonly<Partial<Record<number, ProviderErrorKind>>> = {
  400: 'input',
  401: 'auth',
  403: 'auth',
  404: 'not_found',
  405: 'input',
  408: 'timeout',
  413: 'input',
  422: 'input',
  429: 'rate_limit',
  504: 'timeout',
}

/**
 * A timeout response after a submit may have billed the job, so it keeps
 * the timeout kind that jobs treat as uncertain.
 */
function kindForStatus(status: number): ProviderErrorKind {
  const kind = STATUS_KINDS[status]

  if (!isNil(kind)) {
    return kind
  }

  if (status >= 500) {
    return 'server'
  }

  return 'unknown'
}

function codeForStatus(status: number): string {
  return STATUS_CODES[status] ?? 'internal'
}

export interface ResponseErrorParams {
  status: number
  error: UpaiError | null
  isMissingToken: boolean
  fallback?: string
}

function endpointUnauthorizedError(isMissingToken: boolean): ProviderError {
  if (isMissingToken) {
    return customError({
      kind: 'auth',
      status: 401,
      code: 'unauthorized',
      message: 'upai:unauthorized: The endpoint needs a token. Add it in Settings.',
    })
  }

  return customError({
    kind: 'auth',
    status: 401,
    code: 'unauthorized',
    message:
      'upai:unauthorized: The endpoint token is not valid. Open Settings and paste the token.',
  })
}

function tooLargeResponse(error: UpaiError | null): ProviderError {
  if (error?.details.reason === 'quota') {
    return customError({
      kind: 'input',
      status: 413,
      code: 'too_large',
      message: `upai:too_large: ${CUSTOM_QUOTA_MESSAGE}`,
    })
  }

  return customError({
    kind: 'input',
    status: 413,
    code: 'too_large',
    message:
      'upai:too_large: The file is too large for ComfyUI. Use a smaller file or raise the limit in ComfyUI.',
  })
}

/**
 * The one mapper for a failed custom endpoint response.
 */
export function endpointResponseError(params: ResponseErrorParams): ProviderError {
  const { status, error, isMissingToken, fallback } = params

  if (status === 401) {
    return endpointUnauthorizedError(isMissingToken)
  }

  if (status === 403) {
    return customError({
      kind: 'auth',
      status: 403,
      code: 'forbidden',
      message: `upai:forbidden: ${CUSTOM_FORBIDDEN_MESSAGE}`,
    })
  }

  if (status === 413) {
    return tooLargeResponse(error)
  }

  if (!isNil(error)) {
    const normalized = normalizeUpaiError(error)
    const statusKind = kindForStatus(status)
    const kind = normalized.code === 'timeout' ? 'timeout' : statusKind

    return customError({
      kind,
      status,
      code: normalized.code,
      message: normalized.message,
    })
  }

  const code = codeForStatus(status)

  return customError({
    kind: kindForStatus(status),
    status,
    code,
    message: `upai:${code}: ${fallback ?? `Request failed (HTTP ${status})`}`,
  })
}

/** Scheme, host and port only. A pasted `/upai` is dropped by rebuilding the URL. */
export function endpointOrigin(endpoint: CustomEndpoint): string {
  return new URL(endpoint.baseUrl).origin
}

function endpointBaseUrl(endpoint: CustomEndpoint): string {
  return `${endpointOrigin(endpoint)}/upai`
}

function endpointHostname(endpoint: CustomEndpoint): string {
  return new URL(endpoint.baseUrl).hostname
}

/** Hosts a job content URL may point at. Empty when the base URL is invalid. */
export function endpointContentHosts(endpoint: CustomEndpoint): readonly string[] {
  try {
    return [endpointHostname(endpoint)]
  } catch {
    return []
  }
}

export function requestHeaders(isJson: boolean): Dict<string> {
  if (!isJson) {
    return {}
  }

  return { 'Content-Type': 'application/json' }
}

export interface CustomRequestParams {
  endpoint: CustomEndpoint
  path: string
  init: RequestInit
  timeoutMs: number
  phase?: CustomRequestPhase
}

/**
 * Pinned to the endpoint origin, never follows a redirect.
 */
export async function customRequest(params: CustomRequestParams): Promise<Response> {
  const { endpoint, path, init, timeoutMs, phase = 'before_submit' } = params

  await secretsReady()

  const url = new URL(`${endpointBaseUrl(endpoint)}${path}`)

  if (url.origin !== endpointOrigin(endpoint)) {
    throw protocolError('Request outside the endpoint origin')
  }

  assertMockOnly({ url: url.toString(), provider: 'custom endpoint' })

  const timeoutSignal = AbortSignal.timeout(timeoutMs)
  let signal = timeoutSignal

  if (!isNil(init.signal)) {
    signal = AbortSignal.any([init.signal, timeoutSignal])
  }

  const headers: Dict<string> = Object.fromEntries(new Headers(init.headers))

  const token = getEndpointToken(endpoint.id)

  if (!isNil(token)) {
    headers.Authorization = `Bearer ${token}`
  }

  let res: Response

  try {
    res = await fetch(url, {
      ...init,
      headers,
      redirect: 'manual',
      signal,
    })
  } catch (error) {
    throw networkError(error, phase)
  }

  if (res.status >= 300 && res.status < 400) {
    if (!isNil(res.body)) {
      await res.body.cancel().catch(() => {})
    }

    throw protocolError('Endpoint redirect is not allowed')
  }

  return res
}

/**
 * Every protocol error keeps the raw `upai:<code>: <message>` line for the record.
 */
export async function providerErrorFromResponse(
  res: Response,
  isMissingToken = false,
): Promise<ProviderError> {
  const payload: unknown = await readCustomJson(res)
  const parsed = UpaiErrorResponseSchema.safeParse(payload)
  let fallback = `HTTP ${res.status}`
  let error: UpaiError | null = null

  if (isNonEmptyString(res.statusText)) {
    fallback = res.statusText
  }

  if (parsed.success) {
    error = parsed.data.error
  }

  return endpointResponseError({ status: res.status, error, isMissingToken, fallback })
}

interface DeleteCustomJobParams {
  endpoint: CustomEndpoint
  path: string
}

/** Deletes one final custom job. 204 and 404 count as done for best effort. */
export async function deleteCustomJob(params: DeleteCustomJobParams): Promise<void> {
  const { endpoint, path } = params

  const res = await customRequest({
    endpoint,
    path,
    init: { method: 'DELETE', headers: requestHeaders(false) },
    timeoutMs: FETCH_TIMEOUTS.poll,
  })

  if (res.status === 204 || res.status === 404) {
    return
  }

  if (!res.ok) {
    throw await providerErrorFromResponse(res)
  }
}

export async function requestJson(params: CustomRequestParams): Promise<unknown> {
  const res = await customRequest(params)

  if (!res.ok) {
    throw await providerErrorFromResponse(res)
  }

  return readCustomJson(res)
}
