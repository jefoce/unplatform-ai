import fs from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it, vi } from 'vitest'

import type { EndpointInput } from '@/core/api/endpoints'

import { fakeBackend, keychainRoot, setupInjected, until } from './helpers/secrets-access'

const ENDPOINT_A = '11111111-1111-4111-8111-111111111111'
const ENDPOINT_B = '22222222-2222-4222-8222-222222222222'

function endpoint(label: string, token?: string): EndpointInput {
  return {
    id: null,
    label,
    badge: null,
    baseUrl: 'http://127.0.0.1:8188',
    enabled: true,
    pricing: { mode: 'model', usd: 0 },
    instanceId: null,
    lastHealth: null,
    token,
  }
}

async function openDismissedPrompt(backend: ReturnType<typeof fakeBackend>['backend']) {
  const secrets = await setupInjected(backend)
  const ready = secrets.secretsReady()

  await until(() => {
    return secrets.secretStatus().prompt !== null
  })

  await secrets.resolveSecretAccess('not-now')
  await ready

  expect(secrets.secretStatus()).toMatchObject({
    loaded: false,
    probeState: 'needs-access',
    prompt: null,
  })

  return secrets
}

async function seedEndpointFile(): Promise<void> {
  const dir = path.join(keychainRoot(), 'data')

  await fs.mkdir(dir, { recursive: true })

  await fs.writeFile(
    path.join(dir, 'endpoints.json'),
    JSON.stringify({
      badgeCounter: 1,
      endpoints: [
        {
          id: ENDPOINT_A,
          label: 'A',
          badge: 'CU1',
          baseUrl: 'http://127.0.0.1:8188',
          enabled: true,
          pricing: { mode: 'model', usd: 0 },
          instanceId: null,
          lastHealth: null,
        },
      ],
    }),
  )
}

describe('key writes after Not now', () => {
  it('reads existing keys before saving a new key', async () => {
    const { backend, getAll } = fakeBackend({
      probe: async () => {
        return { state: 'needs-access', names: ['OPENROUTER_API_KEY'] }
      },
      getAll: async () => {
        return { OPENROUTER_API_KEY: 'stored-key' }
      },
    })

    const secrets = await openDismissedPrompt(backend)

    await secrets.setSecrets({ OPENROUTER_MANAGEMENT_KEY: 'new-key' })

    expect(getAll).toHaveBeenCalledTimes(1)
    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBe('stored-key')
    expect(secrets.getSecret('OPENROUTER_MANAGEMENT_KEY')).toBe('new-key')
    expect(secrets.secretStatus().loaded).toBe(true)
  })

  it('reads existing keys before saving an endpoint token', async () => {
    const storedTokens = JSON.stringify({ 'existing-a': 'token-a' })

    const { backend, getAll } = fakeBackend({
      kind: 'keychain',
      probe: async () => {
        return {
          state: 'needs-access',
          names: ['OPENROUTER_API_KEY', 'CUSTOM_ENDPOINT_TOKENS'],
        }
      },
      getAll: async () => {
        return {
          OPENROUTER_API_KEY: 'stored-key',
          CUSTOM_ENDPOINT_TOKENS: storedTokens,
        }
      },
    })

    const secrets = await openDismissedPrompt(backend)
    const service = await import('@/server/services/endpoint-save')
    const tokens = await import('@/server/services/endpoint-tokens')

    const saved = await service.saveEndpoints({
      endpoints: [endpoint('Studio', 'token-b')],
    })

    const id = saved.endpoints[0]?.id ?? ''

    expect(getAll).toHaveBeenCalledTimes(1)
    expect(tokens.readTokenMap()).toEqual({ 'existing-a': 'token-a', [id]: 'token-b' })
    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBe('stored-key')
  })
})

describe('key deletes after Not now', () => {
  it('reads existing keys before deleting an endpoint', async () => {
    const storedTokens = JSON.stringify({
      [ENDPOINT_A]: 'token-a',
      [ENDPOINT_B]: 'token-b',
    })

    const { backend, getAll } = fakeBackend({
      kind: 'keychain',
      probe: async () => {
        return { state: 'needs-access', names: ['CUSTOM_ENDPOINT_TOKENS'] }
      },
      getAll: async () => {
        return { CUSTOM_ENDPOINT_TOKENS: storedTokens }
      },
    })

    await seedEndpointFile()

    await openDismissedPrompt(backend)
    const service = await import('@/server/services/endpoint-save')
    const tokens = await import('@/server/services/endpoint-tokens')

    await service.saveEndpoints({ endpoints: [] })

    expect(getAll).toHaveBeenCalledTimes(1)
    expect(tokens.readTokenMap()).toEqual({ [ENDPOINT_B]: 'token-b' })
  })
})

describe('denied interactive reads during key writes', () => {
  it('saves nothing and explains when the interactive read is denied', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const { backend } = fakeBackend({
      probe: async () => {
        return { state: 'needs-access', names: ['OPENROUTER_API_KEY'] }
      },
      getAll: async () => {
        throw new Error('Keychain access was denied')
      },
    })

    const secrets = await openDismissedPrompt(backend)
    const set = vi.spyOn(backend, 'set')

    await expect(secrets.setSecrets({ OPENROUTER_API_KEY: 'new-key' })).rejects.toMatchObject({
      message: "Keys weren't saved. Allow keychain access first.",
    })

    expect(set).not.toHaveBeenCalled()
    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBeNull()

    expect(secrets.secretStatus()).toMatchObject({
      loaded: false,
      prompt: null,
      denied: false,
    })
  })

  it('refuses an endpoint save with the keychain access message after a denied load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const { backend } = fakeBackend({
      kind: 'keychain',
      probe: async () => {
        return { state: 'needs-access', names: ['CUSTOM_ENDPOINT_TOKENS'] }
      },
      getAll: async () => {
        throw new Error('Keychain access was denied')
      },
    })

    const secrets = await setupInjected(backend)
    const ready = secrets.secretsReady()

    await until(() => {
      return secrets.secretStatus().prompt !== null
    })

    await secrets.resolveSecretAccess('continue')
    await ready

    expect(secrets.secretStatus()).toMatchObject({ loaded: false, denied: true })

    const service = await import('@/server/services/endpoint-save')

    await expect(
      service.saveEndpoints({ endpoints: [endpoint('Studio', 'token-b')] }),
    ).rejects.toMatchObject({
      message: "Keys weren't saved. Allow keychain access first.",
    })

    await expect(
      fs.stat(path.join(keychainRoot(), 'data', 'endpoints.json')),
    ).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('writes no endpoints when the interactive read for an endpoint save is denied', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const { backend } = fakeBackend({
      kind: 'keychain',
      probe: async () => {
        return { state: 'needs-access', names: ['CUSTOM_ENDPOINT_TOKENS'] }
      },
      getAll: async () => {
        throw new Error('Keychain access was denied')
      },
    })

    await openDismissedPrompt(backend)
    const set = vi.spyOn(backend, 'set')
    const service = await import('@/server/services/endpoint-save')

    await expect(
      service.saveEndpoints({ endpoints: [endpoint('Studio', 'token-b')] }),
    ).rejects.toMatchObject({
      message: "Keys weren't saved. Allow keychain access first.",
    })

    expect(set).not.toHaveBeenCalled()

    await expect(
      fs.stat(path.join(keychainRoot(), 'data', 'endpoints.json')),
    ).rejects.toMatchObject({ code: 'ENOENT' })
  })
})
