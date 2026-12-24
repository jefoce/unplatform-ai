import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CUSTOM_VIDEO_DOWNLOAD_MAX_BYTES } from '@/core/constants'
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

const { BodyTooLargeError } = await import('@/server/media/read-capped-body')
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

function trackedStream(): {
  stream: ReadableStream<Uint8Array>
  state: { pulls: number; isCancelled: boolean }
} {
  const sizes = [1, 1]
  const state = { pulls: 0, isCancelled: false }

  const stream = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        state.pulls += 1
        const size = sizes.shift()

        if (size === undefined) {
          controller.close()

          return
        }

        controller.enqueue(new Uint8Array(size))
      },
      cancel() {
        state.isCancelled = true
      },
    },
    { highWaterMark: 0 },
  )

  return { stream, state }
}

describe('fetchCustomResultBuffer cap', () => {
  it('rejects an oversized declared result before reading it', async () => {
    const tracked = trackedStream()

    fetchMock.mockResolvedValue(
      new Response(tracked.stream, {
        status: 200,
        headers: {
          'content-length': String(CUSTOM_VIDEO_DOWNLOAD_MAX_BYTES + 1),
        },
      }),
    )

    await expect(
      fetchCustomResultBuffer({
        kind: 'video',
        endpoint: ENDPOINT,
        url: 'http://127.0.0.1:8188/upai/files/out.png',
      }),
    ).rejects.toBeInstanceOf(BodyTooLargeError)

    expect(tracked.state.pulls).toBe(0)
    expect(tracked.state.isCancelled).toBe(true)
  })
})
