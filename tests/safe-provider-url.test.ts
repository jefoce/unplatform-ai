import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createMockTransport, redirect } from './helpers/safe-fetch-mock'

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

const { isPrivateAddress, safeFetchProviderUrl } = await import('@/server/providers/safe-fetch')
const transport = createMockTransport()
const PUBLIC = [{ address: '93.184.216.34', family: 4 }]
const HOSTS = ['openrouter.ai']

const unwantedFetch = vi.fn(async () => {
  throw new Error('safe fetch must not use bare fetch')
})

async function call(url: string): Promise<Response> {
  return safeFetchProviderUrl({ url, hosts: HOSTS, timeoutMs: 5000 })
}

beforeEach(() => {
  transport.reset()
  lookup.mockReset()
  lookup.mockResolvedValue(PUBLIC)
  httpsRequest.mockReset()
  httpsRequest.mockImplementation(transport.mockRequest)
  unwantedFetch.mockClear()
  vi.stubGlobal('fetch', unwantedFetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('safeFetchProviderUrl allowed targets', () => {
  it('fetches an allowlisted https URL through a pinned lookup', async () => {
    const response = await call('https://openrouter.ai/video.mp4')

    expect(await response.text()).toBe('video')
    expect(transport.calls).toHaveLength(1)
    expect(transport.calls[0]?.url.href).toBe('https://openrouter.ai/video.mp4')
    expect(transport.calls[0]?.options.servername).toBe('openrouter.ai')
    expect(lookup).toHaveBeenCalledTimes(1)
    expect(unwantedFetch).not.toHaveBeenCalled()
  })

  it('allows a subdomain of an allowlisted host', async () => {
    await call('https://cdn.openrouter.ai/video.mp4')

    expect(transport.calls).toHaveLength(1)
    expect(transport.calls[0]?.url.hostname).toBe('cdn.openrouter.ai')
  })

  it('rejects plain http', async () => {
    await expect(call('http://openrouter.ai/video.mp4')).rejects.toThrow('https')
    expect(transport.calls).toHaveLength(0)
  })

  it('rejects a host outside the allowlist', async () => {
    await expect(call('https://evil.example/video.mp4')).rejects.toThrow('not allowed')
    expect(transport.calls).toHaveLength(0)
  })
})

describe('safeFetchProviderUrl private targets', () => {
  it('rejects loopback, private and link-local answers', async () => {
    for (const address of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '169.254.1.1', '::1']) {
      lookup.mockResolvedValueOnce([{ address, family: 4 }])

      await expect(call('https://openrouter.ai/video.mp4')).rejects.toThrow('private address')
    }

    expect(transport.calls).toHaveLength(0)
  })

  it('rejects a literal private host even when allowlisted', async () => {
    await expect(
      safeFetchProviderUrl({
        url: 'https://127.0.0.1/video.mp4',
        hosts: ['127.0.0.1'],
        timeoutMs: 5000,
      }),
    ).rejects.toThrow('private address')

    expect(transport.calls).toHaveLength(0)
  })
})

describe('safeFetchProviderUrl redirects', () => {
  it('follows a redirect to another allowlisted host', async () => {
    transport.queue(redirect('https://cdn.openrouter.ai/video.mp4'))

    const response = await call('https://openrouter.ai/video.mp4')

    expect(await response.text()).toBe('video')
    expect(transport.calls).toHaveLength(2)
    expect(transport.calls[1]?.url.href).toBe('https://cdn.openrouter.ai/video.mp4')
  })

  it('rejects a redirect to a host outside the allowlist', async () => {
    transport.queue(redirect('https://evil.example/video.mp4'))

    await expect(call('https://openrouter.ai/video.mp4')).rejects.toThrow('not allowed')
    expect(transport.calls).toHaveLength(1)
  })

  it('rejects a redirect to http', async () => {
    transport.queue(redirect('http://openrouter.ai/video.mp4'))

    await expect(call('https://openrouter.ai/video.mp4')).rejects.toThrow('https')
    expect(transport.calls).toHaveLength(1)
  })

  it('rejects more than three redirects', async () => {
    transport.queue(redirect('https://openrouter.ai/again'))
    transport.queue(redirect('https://openrouter.ai/again'))
    transport.queue(redirect('https://openrouter.ai/again'))
    transport.queue(redirect('https://openrouter.ai/again'))

    await expect(call('https://openrouter.ai/video.mp4')).rejects.toThrow('too many times')
    expect(transport.calls).toHaveLength(4)
  })
})

describe('isPrivateAddress', () => {
  it('flags every reserved IPv4 and IPv6 range', () => {
    const privateAddresses = [
      '0.0.0.0',
      '10.0.0.1',
      '100.64.0.1',
      '127.0.0.1',
      '169.254.1.1',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.1',
      '198.18.0.1',
      '224.0.0.1',
      '240.0.0.1',
      '::',
      '::1',
      'fc00::1',
      'fd12::1',
      'fe80::1',
      'ff02::1',
      '::ffff:127.0.0.1',
    ]

    expect(
      privateAddresses.filter((address) => {
        return !isPrivateAddress(address)
      }),
    ).toEqual([])
  })

  it('allows public addresses', () => {
    const publicAddresses = ['93.184.216.34', '8.8.8.8', '172.32.0.1', '2001:db8::1']

    expect(
      publicAddresses.filter((address) => {
        return isPrivateAddress(address)
      }),
    ).toEqual([])
  })
})
