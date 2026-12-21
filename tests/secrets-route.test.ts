import { describe, expect, it, vi } from 'vitest'

import type { SecretStatus } from '@/core/types'

import { fakeBackend, setupInjected } from './helpers/secrets-access'

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

function request(): Request {
  return new Request('http://127.0.0.1:3000/api/settings/secrets', {
    headers: { host: '127.0.0.1:3000' },
  })
}

async function readStatus(response: Response): Promise<SecretStatus> {
  return (await response.json()) as SecretStatus
}

describe('secrets status route prompts', () => {
  it('returns the explain prompt without reading keys', async () => {
    const getAll = vi.fn(async () => {
      return { OPENROUTER_API_KEY: 'stored' }
    })

    const { backend } = fakeBackend({
      probe: async () => {
        return { state: 'needs-access', names: ['OPENROUTER_API_KEY'] }
      },
      getAll,
    })

    const secrets = await setupInjected(backend)
    const route = await import('@/app/api/settings/secrets/route')
    const response = await route.GET(request())
    const status = await readStatus(response)

    expect(response.status).toBe(200)

    expect(status).toMatchObject({
      loading: true,
      denied: false,
      probeState: 'needs-access',
      prompt: { kind: 'explain', names: ['OPENROUTER_API_KEY'] },
    })

    expect(getAll).not.toHaveBeenCalled()
    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBeNull()
  })

  it('returns the restore prompt without reading keys', async () => {
    const getAll = vi.fn(async () => {
      return { OPENROUTER_API_KEY: 'stored' }
    })

    const { backend } = fakeBackend({
      probe: async () => {
        return { state: 'has-access', names: ['OPENROUTER_API_KEY'] }
      },
      getAll,
    })

    const secrets = await setupInjected(backend, false)
    const route = await import('@/app/api/settings/secrets/route')
    const response = await route.GET(request())
    const status = await readStatus(response)

    expect(status).toMatchObject({
      loading: true,
      denied: false,
      restoreAvailable: true,
      probeState: 'has-access',
      prompt: { kind: 'restore', names: ['OPENROUTER_API_KEY'] },
    })

    expect(getAll).not.toHaveBeenCalled()
    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBeNull()
  })
})

describe('secrets status route outcomes', () => {
  it('returns an empty status when the keychain has no keys', async () => {
    const getAll = vi.fn(async () => {
      return { OPENROUTER_API_KEY: 'stored' }
    })

    const { backend } = fakeBackend({
      probe: async () => {
        return { state: 'no-keys', names: [] }
      },
      getAll,
    })

    await setupInjected(backend)
    const route = await import('@/app/api/settings/secrets/route')
    const response = await route.GET(request())
    const status = await readStatus(response)

    expect(status).toMatchObject({
      loading: false,
      denied: false,
      probeState: 'no-keys',
      prompt: null,
    })

    expect(getAll).not.toHaveBeenCalled()
  })

  it('returns loaded keys when the keychain is accessible', async () => {
    const getAll = vi.fn(async () => {
      return { OPENROUTER_API_KEY: 'stored' }
    })

    const { backend } = fakeBackend({
      probe: async () => {
        return { state: 'has-access', names: ['OPENROUTER_API_KEY'] }
      },
      getAll,
    })

    await setupInjected(backend)
    const route = await import('@/app/api/settings/secrets/route')
    const response = await route.GET(request())
    const status = await readStatus(response)

    expect(status).toMatchObject({
      loading: false,
      denied: false,
      prompt: null,
      probeState: 'has-access',
    })

    expect(status.keys.OPENROUTER_API_KEY.set).toBe(true)
    expect(getAll).toHaveBeenCalledTimes(1)
  })
})
