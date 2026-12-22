import { createHash } from 'node:crypto'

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
      instanceId: null,
      lastHealth: {
        protocol: 1,
        serverVersion: '1.0.0',
        maxRunning: 2,
        lanAllowed: false,
        authRequired: false,
        maxUploadBytes: 128,
        resultDelete: false,
        checkedAt: '2026-01-01T00:00:00.000Z',
      },
    } satisfies CustomEndpoint,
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

const { ensureFileRef } = await import('@/server/providers/custom/custom-endpoint-upload')

const BYTES = Buffer.from('image-bytes')
const SHA256 = createHash('sha256').update(BYTES).digest('hex')
const REF = `upai-upload:${SHA256}`
const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

function uploadBody(): unknown {
  return {
    sha256: SHA256,
    ref: REF,
    size: BYTES.length,
    content_type: 'image/png',
    filename: `${SHA256}.png`,
  }
}

function params(): Parameters<typeof ensureFileRef>[0] {
  return {
    endpoint: source.endpoint,
    bytes: BYTES,
    mime: 'image/png',
    ext: 'png',
    signal: new AbortController().signal,
  }
}

describe('ensureFileRef', () => {
  it('returns the ref when HEAD reports the hash', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 200 }))

    expect(await ensureFileRef(params())).toBe(REF)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('uploads the file when HEAD reports 404', async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(jsonResponse(uploadBody(), 201))

    expect(await ensureFileRef(params())).toBe(REF)
    expect(fetchMock).toHaveBeenCalledTimes(2)

    const post = fetchMock.mock.calls[1]?.[1]

    expect(post?.method).toBe('POST')
    expect(post?.body).toBeInstanceOf(FormData)
  })

  it('rejects bytes above the endpoint limit before any request', async () => {
    const oversized = {
      ...params(),
      bytes: Buffer.alloc(129),
    }

    await expect(ensureFileRef(oversized)).rejects.toMatchObject({
      kind: 'input',
      code: 'too_large',
    })

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
