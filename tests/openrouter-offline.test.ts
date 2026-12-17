import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { OPENROUTER_UNREACHABLE_REASON } from '@/core/providers/openrouter'
import { __resetOpenRouterOfflineForTests } from '@/server/providers/mock/openrouter-mock-state'
import {
  getProviderAccount,
  registerAccountSecretsListener,
} from '@/server/providers/openrouter/account'
import { __setSecretsBackendForTests, setSecrets } from '@/server/secrets'

import { memoryBackend } from './helpers/secrets'

beforeEach(async () => {
  vi.stubEnv('OPENROUTER_API_KEY', '')
  vi.stubEnv('OPENROUTER_MANAGEMENT_KEY', '')

  __resetOpenRouterOfflineForTests()
  registerAccountSecretsListener()
  __setSecretsBackendForTests(memoryBackend({ OPENROUTER_API_KEY: 'key-a' }))
  await setSecrets({ OPENROUTER_API_KEY: 'key-a' })
})

afterEach(() => {
  __resetOpenRouterOfflineForTests()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('OpenRouter reachability', () => {
  it('marks the account unreachable when the key fetch cannot reach the network', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed')
      }),
    )

    const account = await getProviderAccount({ fresh: true })

    expect(account.isReachable).toBe(false)
    expect(account.error).toBe(OPENROUTER_UNREACHABLE_REASON)
  })

  it('marks the account unreachable when the request times out', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new DOMException('timeout', 'TimeoutError')
      }),
    )

    const account = await getProviderAccount({ fresh: true })

    expect(account.isReachable).toBe(false)
    expect(account.error).toBe(OPENROUTER_UNREACHABLE_REASON)
  })

  it('marks the account unreachable when the request is aborted', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new DOMException('aborted', 'AbortError')
      }),
    )

    const account = await getProviderAccount({ fresh: true })

    expect(account.isReachable).toBe(false)
    expect(account.error).toBe(OPENROUTER_UNREACHABLE_REASON)
  })

  it('keeps the account reachable when OpenRouter answers with an HTTP error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response('nope', { status: 401 })
      }),
    )

    const account = await getProviderAccount({ fresh: true })

    expect(account.isReachable).toBe(true)
    expect(account.error).toContain('OpenRouter 401')
  })

  it('recovers to reachable on the next good key response', async () => {
    const fetchMock = vi.fn(async (): Promise<Response> => {
      throw new TypeError('fetch failed')
    })

    vi.stubGlobal('fetch', fetchMock)

    const offline = await getProviderAccount({ fresh: true })

    expect(offline.isReachable).toBe(false)

    fetchMock.mockImplementation(async () => {
      return new Response(JSON.stringify({ data: { limit: 100, limit_remaining: 7 } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    })

    const online = await getProviderAccount({ fresh: true })

    expect(online.isReachable).toBe(true)
    expect(online.error).toBeNull()
    expect(online.keyLimitRemaining).toBe(7)
  })
})
