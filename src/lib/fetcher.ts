import { isNil, isUndefined } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'

interface ApiErrorParams {
  status: number
  message: string
  details?: string[]
  body?: unknown
}

/**
 * Thrown for any non-2xx API response.
 */
export class ApiError extends Error {
  readonly status: number
  readonly details?: string[]
  readonly body?: unknown

  constructor(params: ApiErrorParams) {
    const { status, message, details, body } = params

    super(message)
    this.name = 'ApiError'
    this.status = status
    this.details = details
    this.body = body
  }
}

/** Thrown on 401 so the UI can tell a lost session from a load failure. */
export class SessionError extends ApiError {
  constructor(params: ApiErrorParams) {
    super(params)
    this.name = 'SessionError'
  }
}

interface ErrorBody {
  error?: string
  details?: string[]
}

const MODEL_ROUTE_PATH = /^\/api\/models(?:\/|$)/
const DOWNLOAD_UNAVAILABLE = 'Download service unavailable. Restart the app.'

/**
 * Request path, or the raw value when it does not parse as a URL.
 */
function pathOf(url: string): string {
  try {
    return new URL(url, 'http://localhost').pathname
  } catch {
    return url
  }
}

async function throwApiError(response: Response, url: string): Promise<never> {
  const body = (await response.json().catch(() => {
    return null
  })) as ErrorBody | null

  const path = pathOf(url)

  // A missing route answers HTML, so a JSON parse failure means no API route matched.
  if (isNil(body) && response.status === 404 && MODEL_ROUTE_PATH.test(path)) {
    // eslint-disable-next-line no-console -- The only client record of a missing API route.
    console.error(`[unplatform-ai] ${response.status} ${path}`)

    throw new ApiError({
      status: 404,
      message: `${DOWNLOAD_UNAVAILABLE} (${path})`,
    })
  }

  const details = body?.details
  const message = body?.error ?? response.statusText ?? `Request failed (${response.status})`

  if (response.status === 401) {
    throw new SessionError({ status: 401, message: 'Session lost. Restart the app.', details })
  }

  const isBodyMissing = isNil(body)
  const errorBody = isBodyMissing ? undefined : body

  throw new ApiError({
    status: response.status,
    message,
    details,
    body: errorBody,
  })
}

async function readJson<T>(response: Response): Promise<T> {
  if (response.status === 204) {
    return undefined as T
  }

  const text = await response.text()

  if (text === '') {
    return undefined as T
  }

  // Own API, typed by the shared core shape, not validated.
  const parsed: unknown = JSON.parse(text)

  return parsed as T
}

/**
 * SWR fetcher: GET with same-origin credentials.
 */
export async function fetcher<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { method: 'GET', credentials: 'same-origin', ...init })

  if (!response.ok) {
    return throwApiError(response, url)
  }

  return readJson<T>(response)
}

/**
 * GET that returns the raw body as a Blob, for images and other binary payloads.
 */
export async function apiBlob(url: string): Promise<Blob> {
  const response = await fetch(url, { method: 'GET', credentials: 'same-origin' })

  if (!response.ok) {
    return throwApiError(response, url)
  }

  return response.blob()
}

/**
 * JSON request helper. Adds JSON headers unless the body is FormData.
 */
export async function apiRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  const body = init?.body
  const isForm = body instanceof FormData

  if (isNonEmptyString(body) && !isForm && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(url, { credentials: 'same-origin', ...init, headers })

  if (!response.ok) {
    return throwApiError(response, url)
  }

  return readJson<T>(response)
}

function bodyValue(body: unknown): string | undefined {
  if (isUndefined(body)) {
    return undefined
  }

  return JSON.stringify(body)
}

export function apiPost<T>(url: string, body?: unknown): Promise<T> {
  return apiRequest<T>(url, {
    method: 'POST',
    body: bodyValue(body),
  })
}

interface ApiPostWithHeadersParams {
  url: string
  body?: unknown
  headers?: HeadersInit
}

/**
 * POST that carries caller headers, used for the one Generate key.
 */
export function apiPostWithHeaders<T>(params: ApiPostWithHeadersParams): Promise<T> {
  const { url, body, headers } = params

  return apiRequest<T>(url, {
    method: 'POST',
    body: bodyValue(body),
    headers,
  })
}

export function apiPatch<T>(url: string, body?: unknown): Promise<T> {
  return apiRequest<T>(url, {
    method: 'PATCH',
    body: bodyValue(body),
  })
}

export function apiDelete<T>(url: string, body?: unknown): Promise<T> {
  return apiRequest<T>(url, {
    method: 'DELETE',
    body: bodyValue(body),
  })
}
