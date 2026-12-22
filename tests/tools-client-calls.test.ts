import { randomUUID } from 'node:crypto'

import { describe, expect, it, vi } from 'vitest'

describe('tool client', () => {
  it('builds the list, get, create, cancel, remove, available and segment calls', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = []

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init })

        if (init?.method === 'DELETE' || init?.method === 'POST') {
          if (url.endsWith('/cancel')) {
            return new Response(JSON.stringify({ outcome: 'unconfirmed' }))
          }

          return new Response(JSON.stringify({}))
        }

        return new Response(JSON.stringify([]))
      }),
    )

    const client = await import('@/lib/api/tools')
    const id = randomUUID()

    await client.listTools()
    await client.getTool(id)

    await client.createTool({
      role: 'upscale',
      engine: 'builtin',
      source: { uploadId: 'upload-1' },
      fromVersionId: null,
      inputs: { scale: 2 },
    })

    const outcome = await client.cancelTool(id)

    expect(outcome).toBe('unconfirmed')

    await client.removeTool(id)
    await client.availableTools({ role: 'upscale', kind: 'image' })

    await client.segmentTool({
      source: { uploadId: 'upload-1' },
      inputs: { points: [{ x: 1, y: 2, label: 1 }] },
    })

    expect(
      calls.map((call) => {
        return call.url
      }),
    ).toEqual([
      '/api/tools',
      `/api/tools/${id}`,
      '/api/tools',
      `/api/tools/${id}/cancel`,
      `/api/tools/${id}`,
      '/api/tools/available?role=upscale&kind=image',
      '/api/tools/segment',
    ])

    expect(calls[2]?.init?.method).toBe('POST')
    expect(calls[4]?.init?.method).toBe('DELETE')

    const idempotencyKey = new Headers(calls[2]?.init?.headers).get('Idempotency-Key')

    expect(idempotencyKey).toMatch(/^[0-9a-f-]{36}$/)

    vi.unstubAllGlobals()
  })

  it('sends a fresh Idempotency-Key for each create', async () => {
    const keys: Array<string | null> = []

    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      keys.push(new Headers(init?.headers).get('Idempotency-Key'))

      return new Response(JSON.stringify({}))
    })

    vi.stubGlobal('fetch', fetchMock)

    const client = await import('@/lib/api/tools')

    const body = {
      role: 'upscale',
      engine: 'builtin',
      source: { uploadId: 'upload-1' },
      fromVersionId: null,
      inputs: { scale: 2 },
    } as const

    await client.createTool(body)
    await client.createTool(body)

    expect(keys[0]).not.toBeNull()
    expect(keys[1]).not.toBeNull()
    expect(keys[0]).not.toBe(keys[1])

    vi.unstubAllGlobals()
  })
})
