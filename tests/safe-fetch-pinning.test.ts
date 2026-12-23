import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockTransport, invokePin, redirect } from './helpers/safe-fetch-mock'

const lookup = vi.hoisted(() => {
  return vi.fn<(host: string) => Promise<{ address: string; family: number }[]>>()
})

const httpsRequest = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('node:dns/promises', () => {
  return { lookup }
})

vi.mock('node:https', () => {
  return { request: httpsRequest }
})

const { safeFetchProviderUrl } = await import('@/server/providers/safe-fetch')
const transport = createMockTransport()
const PUBLIC = [{ address: '93.184.216.34', family: 4 }]
const HOSTS = ['openrouter.ai']

async function call(url: string): Promise<Response> {
  return safeFetchProviderUrl({ url, hosts: HOSTS, timeoutMs: 5000 })
}

beforeEach(() => {
  transport.reset()
  lookup.mockReset()
  lookup.mockResolvedValue(PUBLIC)
  httpsRequest.mockReset()
  httpsRequest.mockImplementation(transport.mockRequest)
})

afterEach(() => {
  vi.clearAllMocks()
})

describe('safeFetchProviderUrl pinned lookup', () => {
  it('pins the checked address when DNS changes before connect', async () => {
    let pinned: unknown

    transport.onRequest = (callRecord) => {
      lookup.mockResolvedValue([{ address: '10.0.0.1', family: 4 }])
      pinned = invokePin(callRecord.options, { all: false, family: 0 })
    }

    const response = await call('https://openrouter.ai/video.mp4')

    expect(await response.text()).toBe('video')
    expect(pinned).toBe('93.184.216.34')
    expect(lookup).toHaveBeenCalledTimes(1)
  })

  it('returns all pinned addresses to an all lookup request', async () => {
    let pinned: unknown

    transport.onRequest = (callRecord) => {
      pinned = invokePin(callRecord.options, { all: true })
    }

    const response = await call('https://openrouter.ai/video.mp4')

    expect(await response.text()).toBe('video')
    expect(pinned).toEqual(PUBLIC)
  })

  it('re-validates and pins every redirect hop', async () => {
    const firstPin = { address: '93.184.216.34', family: 4 }
    const secondPin = { address: '151.101.1.69', family: 4 }
    const pinned: unknown[] = []

    lookup.mockReset()
    lookup.mockResolvedValueOnce([firstPin]).mockResolvedValueOnce([secondPin])
    transport.queue(redirect('https://cdn.openrouter.ai/video.mp4'))

    transport.onRequest = (callRecord) => {
      pinned.push(invokePin(callRecord.options, { all: false, family: 0 }))
    }

    const response = await call('https://openrouter.ai/video.mp4')

    expect(await response.text()).toBe('video')
    expect(pinned).toEqual([firstPin.address, secondPin.address])
    expect(transport.calls).toHaveLength(2)
  })
})

describe('safeFetchProviderUrl private redirects', () => {
  it('rejects a redirect to a host that resolves to a private address', async () => {
    lookup.mockReset()
    lookup.mockResolvedValueOnce(PUBLIC).mockResolvedValueOnce([{ address: '10.0.0.1', family: 4 }])
    transport.queue(redirect('https://cdn.openrouter.ai/video.mp4'))

    await expect(call('https://openrouter.ai/video.mp4')).rejects.toThrow('private address')
    expect(transport.calls).toHaveLength(1)
  })

  it('rejects a redirect to a private literal IP even when allowlisted', async () => {
    transport.queue(redirect('https://10.0.0.1/video.mp4'))

    await expect(
      safeFetchProviderUrl({
        url: 'https://openrouter.ai/video.mp4',
        hosts: ['openrouter.ai', '10.0.0.1'],
        timeoutMs: 5000,
      }),
    ).rejects.toThrow('private address')

    expect(transport.calls).toHaveLength(1)
  })
})
