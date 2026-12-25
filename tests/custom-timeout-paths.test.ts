import { isNil } from 'lodash-es'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

import {
  IMAGE_INPUT,
  IMAGE_PRESET,
  VIDEO_INPUT,
  VIDEO_MEDIA,
  VIDEO_PRESET,
} from './helpers/custom-timeout-fixtures'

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
    endpointQueueKey: (endpoint: CustomEndpoint) => {
      return endpoint.id
    },
    getEndpointsSync: () => {
      return []
    },
    getEndpointToken: () => {
      return null
    },
    getEndpointSync: (id: string) => {
      return id === source.endpoint.id ? source.endpoint : null
    },
  }
})

const { createCustomImageProvider } = await import('@/server/providers/custom/image')
const { createCustomVideoProvider } = await import('@/server/providers/custom/video')
const { fetchCustomResultBuffer } = await import('@/server/providers/custom/result')
const { ensureFileRef } = await import('@/server/providers/custom/custom-endpoint-upload')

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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function respondInOrder(responses: readonly Response[]): void {
  const queue = [...responses]

  fetchMock.mockImplementation(async () => {
    const next = queue.shift()

    if (isNil(next)) {
      throw new Error('Unexpected fetch')
    }

    return next
  })
}

function rejectWithTimeout(): void {
  fetchMock.mockImplementation(async () => {
    throw timeoutFailure()
  })
}

function imageSubmit(): Promise<unknown> {
  return createCustomImageProvider(ENDPOINT).generate({
    preset: IMAGE_PRESET,
    input: IMAGE_INPUT,
    references: [],
  })
}

function videoSubmit(): Promise<unknown> {
  return createCustomVideoProvider(ENDPOINT).submit({
    preset: VIDEO_PRESET,
    input: VIDEO_INPUT,
    media: VIDEO_MEDIA,
  })
}

function videoContent(): Promise<unknown> {
  return createCustomVideoProvider(ENDPOINT).fetchContent({
    job: { jobId: 'job-1', submittedAt: '' },
    index: 0,
    fallback: null,
  })
}

function uploadFileRef(): Promise<unknown> {
  return ensureFileRef({
    endpoint: ENDPOINT,
    bytes: Buffer.alloc(0),
    mime: 'image/png',
    ext: 'png',
    signal: new AbortController().signal,
  })
}

function resultBuffer(): Promise<unknown> {
  return fetchCustomResultBuffer({
    kind: 'video',
    endpoint: ENDPOINT,
    url: 'http://127.0.0.1:8188/upai/result.png',
  })
}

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

interface ResponsePathCase {
  name: string
  responses: (response: Response) => Response[]
  run: () => Promise<unknown>
}

const RESPONSE_PATHS: readonly ResponsePathCase[] = [
  {
    name: 'image submit',
    responses: (response) => {
      return [response]
    },
    run: imageSubmit,
  },
  {
    name: 'video submit',
    responses: (response) => {
      return [response]
    },
    run: videoSubmit,
  },
  {
    name: 'upload',
    responses: (response) => {
      return [new Response(null, { status: 404 }), response]
    },
    run: uploadFileRef,
  },
  {
    name: 'tool result',
    responses: (response) => {
      return [response]
    },
    run: resultBuffer,
  },
]

for (const pathCase of RESPONSE_PATHS) {
  describe(`custom ${pathCase.name} responses`, () => {
    it.each(HTTP_CASES)('maps $label', async (httpCase) => {
      respondInOrder(pathCase.responses(responseOf(httpCase)))

      await expect(pathCase.run()).rejects.toMatchObject({
        kind: httpCase.kind,
        code: httpCase.code,
      })
    })
  })
}

interface TimeoutPathCase {
  name: string
  kind: 'timeout' | 'server'
  code: string
  run: () => Promise<unknown>
}

const TIMEOUT_PATHS: readonly TimeoutPathCase[] = [
  { name: 'image submit after submit', kind: 'timeout', code: 'timeout', run: imageSubmit },
  { name: 'video submit after submit', kind: 'timeout', code: 'timeout', run: videoSubmit },
  { name: 'video result after submit', kind: 'timeout', code: 'timeout', run: videoContent },
  { name: 'tool result after submit', kind: 'timeout', code: 'timeout', run: resultBuffer },
  { name: 'upload before submit', kind: 'server', code: 'timeout', run: uploadFileRef },
]

describe('custom timeout paths', () => {
  it.each(TIMEOUT_PATHS)('classifies $name', async (pathCase) => {
    rejectWithTimeout()

    await expect(pathCase.run()).rejects.toMatchObject({
      kind: pathCase.kind,
      code: pathCase.code,
    })
  })

  it('keeps an unusable 2xx image submit response charged unknown', async () => {
    respondInOrder([jsonResponse({})])

    await expect(imageSubmit()).rejects.toMatchObject({ kind: 'charged_unknown', status: 0 })
  })
})
