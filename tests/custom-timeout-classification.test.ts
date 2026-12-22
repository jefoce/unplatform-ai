import { isNil } from 'lodash-es'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

const source = vi.hoisted(() => {
  return {
    endpoint: {
      id: 'ep1',
      label: 'Local',
      badge: 'CU1',
      baseUrl: 'http://127.0.0.1:8188',
      enabled: true,
      pricing: { mode: 'model', usd: 0 },
      instanceId: 'pack-1',
      lastHealth: null,
    },
  }
})

vi.mock('@/server/secrets', () => {
  return {
    getSecret: () => {
      return null
    },
    secretsReady: async () => {},
    secretsReadyForRead: async () => {},
  }
})

vi.mock('@/server/providers/custom/endpoint-source', () => {
  return {
    getEndpointToken: () => {
      return null
    },
    getEndpointSync: (id: string) => {
      return id === source.endpoint.id ? source.endpoint : null
    },
  }
})

const { chargedUnknownError, networkError, timeoutError } =
  await import('@/server/providers/custom/errors')

const { customRequest, providerErrorFromResponse } = await import('@/server/providers/custom/http')

const ENDPOINT = source.endpoint as unknown as CustomEndpoint
const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function timeoutFailure(): Error {
  const error = new Error('slow')

  error.name = 'TimeoutError'

  return error
}

function rejectWithTimeout(): void {
  fetchMock.mockImplementation(async () => {
    throw timeoutFailure()
  })
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

describe('custom timeout phase classification', () => {
  it('keeps a network error before submit non-charged', () => {
    const error = networkError(new TypeError('fetch failed'))

    expect(error).toMatchObject({ kind: 'server', code: 'comfy_unavailable', status: 0 })
  })

  it('keeps a timeout before submit non-charged', () => {
    const error = networkError(timeoutFailure(), 'before_submit')

    expect(error).toMatchObject({ kind: 'server', code: 'timeout', status: 0 })
  })

  it('maps a timeout after submit to kind timeout', () => {
    const error = networkError(timeoutFailure(), 'after_submit')

    expect(error).toMatchObject({ kind: 'timeout', code: 'timeout', status: 0 })
  })

  it('maps a job deadline timeout to kind timeout', () => {
    expect(timeoutError()).toMatchObject({ kind: 'timeout', code: 'timeout', status: 0 })
  })

  it('keeps the unknown-charge helper kind', () => {
    expect(chargedUnknownError('Invalid submit response')).toMatchObject({
      kind: 'charged_unknown',
      status: 0,
    })
  })

  it('keeps a before-submit request timeout non-charged', async () => {
    rejectWithTimeout()

    await expect(
      customRequest({
        endpoint: ENDPOINT,
        path: '/api/v1/health',
        init: {},
        timeoutMs: 100,
        phase: 'before_submit',
      }),
    ).rejects.toMatchObject({ kind: 'server', code: 'timeout' })
  })

  it('maps an after-submit request timeout to kind timeout', async () => {
    rejectWithTimeout()

    await expect(
      customRequest({
        endpoint: ENDPOINT,
        path: '/api/v1/videos',
        init: { method: 'POST' },
        timeoutMs: 100,
        phase: 'after_submit',
      }),
    ).rejects.toMatchObject({ kind: 'timeout', code: 'timeout' })
  })
})

interface HttpCase {
  label: string
  status: number
  body: unknown
  kind: 'timeout' | 'server'
  code: string
}

const HTTP_CASES: readonly HttpCase[] = [
  { label: '408 without a body', status: 408, body: null, kind: 'timeout', code: 'timeout' },
  {
    label: '504 with a timeout body',
    status: 504,
    body: { error: { code: 'timeout', message: 'wait limit', details: {} } },
    kind: 'timeout',
    code: 'timeout',
  },
  {
    label: '502 with a job_failed body',
    status: 502,
    body: { error: { code: 'job_failed', message: 'job failed', details: {} } },
    kind: 'server',
    code: 'job_failed',
  },
  {
    label: '500 with a timeout body',
    status: 500,
    body: { error: { code: 'timeout', message: 'timed out', details: {} } },
    kind: 'timeout',
    code: 'timeout',
  },
]

function responseOf(httpCase: HttpCase): Response {
  if (isNil(httpCase.body)) {
    return new Response(null, { status: httpCase.status })
  }

  return jsonResponse(httpCase.body, httpCase.status)
}

describe('custom response mapping', () => {
  it.each(HTTP_CASES)('maps $label', async (httpCase) => {
    const error = await providerErrorFromResponse(responseOf(httpCase))

    expect(error).toMatchObject({
      kind: httpCase.kind,
      code: httpCase.code,
      status: httpCase.status,
    })
  })
})
