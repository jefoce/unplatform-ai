import { afterEach, describe, expect, it, vi } from 'vitest'

import { getProviderAccount } from '@/server/providers/openrouter/account'

vi.mock('@/server/secrets', () => {
  return {
    getSecret: (name: string) => {
      return `${name}-value`
    },
    registerSecretsListener: vi.fn(),
    secretsReadyForRead: () => {
      return Promise.resolve()
    },
  }
})

function stubStatus(key: number, credits: number): void {
  vi.stubGlobal('fetch', (url: string) => {
    const isKey = url.endsWith('/key')
    const status = isKey ? key : credits

    if (status !== 200) {
      return Promise.resolve(new Response('', { status }))
    }

    return Promise.resolve(Response.json({ data: { limit: 10, limit_remaining: 7 } }))
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('a refused OpenRouter key', () => {
  it('is only the API key, not the management key or a broken server', async () => {
    stubStatus(200, 401)

    await expect(getProviderAccount({ fresh: true })).resolves.toMatchObject({
      isKeyRefused: false,
      keyLimitRemaining: 7,
      error: expect.stringContaining('401') as string,
    })

    stubStatus(401, 200)
    await expect(getProviderAccount({ fresh: true })).resolves.toMatchObject({ isKeyRefused: true })

    stubStatus(503, 200)

    await expect(getProviderAccount({ fresh: true })).resolves.toMatchObject({
      isKeyRefused: false,
    })
  })
})
