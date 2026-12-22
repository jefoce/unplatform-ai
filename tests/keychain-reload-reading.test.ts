import { describe, expect, it, vi } from 'vitest'

import type { SecretName } from '@/core/secret-names'

import { fakeBackend, setupInjected, until } from './helpers/secrets-access'

describe('reload while a key read is open', () => {
  it('keeps the waiting state and does not probe again', async () => {
    const read = {
      resolve: null as ((value: Partial<Record<SecretName, string>>) => void) | null,
    }

    const getAll = vi.fn(() => {
      return new Promise<Partial<Record<SecretName, string>>>((resolve) => {
        read.resolve = resolve
      })
    })

    const { backend, probe } = fakeBackend({
      probe: async () => {
        return { state: 'needs-access', names: ['OPENROUTER_API_KEY'] }
      },
      getAll,
    })

    const secrets = await setupInjected(backend)
    const ready = secrets.secretsReady()

    await until(() => {
      return secrets.secretStatus().prompt !== null
    })

    await secrets.resolveSecretAccess('continue')

    await until(() => {
      return secrets.secretStatus().isReading && getAll.mock.calls.length === 1
    })

    await secrets.reloadSecrets()

    expect(probe).toHaveBeenCalledTimes(1)
    expect(getAll).toHaveBeenCalledTimes(1)

    expect(secrets.secretStatus()).toMatchObject({
      isReading: true,
      loading: true,
      prompt: { kind: 'explain' },
    })

    expect(read.resolve).not.toBeNull()
    read.resolve?.({ OPENROUTER_API_KEY: 'stored' })
    await ready

    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBe('stored')

    expect(secrets.secretStatus()).toMatchObject({
      isReading: false,
      loaded: true,
      prompt: null,
    })
  })
})
