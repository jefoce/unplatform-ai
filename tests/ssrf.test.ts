import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'

vi.mock('@/server/secrets', () => {
  return {
    secretsReady: async () => {},
    secretsReadyForRead: async () => {},
  }
})

vi.mock('@/server/providers/custom/endpoint-source', () => {
  return {
    getEndpointToken: () => {
      return null
    },
  }
})

const { fetchCustomResultBuffer } = await import('@/server/providers/custom/result')

const ENDPOINT: CustomEndpoint = {
  id: 'ep1',
  label: 'ep1',
  badge: 'CU1',
  baseUrl: 'http://127.0.0.1:8188',
  enabled: true,
  pricing: { mode: 'model', usd: 0 },
  instanceId: null,
  lastHealth: null,
}

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchCustomResultBuffer SSRF', () => {
  it('reads a result from the endpoint origin', async () => {
    fetchMock.mockResolvedValue(new Response(Uint8Array.from([1, 2, 3]), { status: 200 }))

    const buffer = await fetchCustomResultBuffer({
      kind: 'video',
      endpoint: ENDPOINT,
      url: 'http://127.0.0.1:8188/upai/files/out.png',
    })

    expect(buffer).toEqual(Buffer.from([1, 2, 3]))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('http://127.0.0.1:8188/upai/files/out.png')
  })

  it('rejects another host before any request', async () => {
    await expect(
      fetchCustomResultBuffer({
        kind: 'video',
        endpoint: ENDPOINT,
        url: 'http://evil.example/out.png',
      }),
    ).rejects.toThrow('Tool result host is not allowed')

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects a file URL', async () => {
    await expect(
      fetchCustomResultBuffer({ kind: 'video', endpoint: ENDPOINT, url: 'file:///etc/passwd' }),
    ).rejects.toThrow('Tool result host is not allowed')

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects a private IP different from the endpoint', async () => {
    await expect(
      fetchCustomResultBuffer({
        kind: 'video',
        endpoint: ENDPOINT,
        url: 'http://192.168.1.50:8188/x.png',
      }),
    ).rejects.toThrow('Tool result host is not allowed')

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects a userinfo host trick', async () => {
    await expect(
      fetchCustomResultBuffer({
        kind: 'video',
        endpoint: ENDPOINT,
        url: 'http://127.0.0.1:8188@169.254.169.254/x.png',
      }),
    ).rejects.toThrow('Tool result host is not allowed')

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects a redirect to another host', async () => {
    fetchMock.mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { location: 'http://evil.example/steal.png' },
      }),
    )

    await expect(
      fetchCustomResultBuffer({
        kind: 'video',
        endpoint: ENDPOINT,
        url: 'http://127.0.0.1:8188/upai/files/out.png',
      }),
    ).rejects.toThrow('Endpoint redirect is not allowed')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[1]?.redirect).toBe('manual')
  })
})
