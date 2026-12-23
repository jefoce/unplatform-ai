import { describe, expect, it, vi } from 'vitest'

import { fakeBackend, setupInjected, until } from './helpers/secrets-access'

describe('secret access state machine', () => {
  it('probes before getAll and waits for continue', async () => {
    const getAll = vi.fn(async () => {
      return { OPENROUTER_API_KEY: 'stored' }
    })

    const { backend, probe } = fakeBackend({
      probe: async () => {
        return { state: 'needs-access', names: ['OPENROUTER_API_KEY'] }
      },
      getAll,
    })

    const secrets = await setupInjected(backend)
    const ready = secrets.secretsReady()
    let isSettled = false

    void ready.then(() => {
      isSettled = true

      return
    })

    await until(() => {
      return secrets.secretStatus().prompt !== null
    })

    expect(secrets.secretStatus()).toMatchObject({
      prompt: {
        kind: 'explain',
        os: process.platform,
        names: ['OPENROUTER_API_KEY'],
        keyType: 'system',
      },
      probeState: 'needs-access',
      loading: true,
      denied: false,
    })

    expect(probe).toHaveBeenCalledTimes(1)
    expect(getAll).not.toHaveBeenCalled()
    expect(isSettled).toBe(false)

    await secrets.resolveSecretAccess('continue')
    await ready

    expect(getAll).toHaveBeenCalledTimes(1)
    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBe('stored')

    expect(secrets.secretStatus()).toMatchObject({
      prompt: null,
      denied: false,
      loadError: null,
      loading: false,
    })

    expect(secrets.secretStatus().keys.OPENROUTER_API_KEY.set).toBe(true)
  })
})

describe('secret access restore decision', () => {
  it('prompts to restore unowned keys and resolves not-now for the session', async () => {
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
    const ready = secrets.secretsReady()

    await until(() => {
      return secrets.secretStatus().prompt !== null
    })

    expect(secrets.secretStatus().prompt).toMatchObject({
      kind: 'restore',
      os: process.platform,
      names: ['OPENROUTER_API_KEY'],
    })

    expect(secrets.secretStatus().restoreAvailable).toBe(true)
    expect(getAll).not.toHaveBeenCalled()

    await secrets.resolveSecretAccess('not-now')
    await ready

    expect(secrets.secretStatus()).toMatchObject({
      prompt: null,
      restoreAvailable: true,
      loading: false,
      denied: false,
    })

    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBeNull()
    expect(getAll).not.toHaveBeenCalled()

    await secrets.reloadSecrets()
    expect(secrets.secretStatus().prompt).toMatchObject({ kind: 'restore' })
    expect(secrets.secretStatus().restoreAvailable).toBe(true)
    expect(getAll).not.toHaveBeenCalled()

    await secrets.resolveSecretAccess('restore')

    expect(getAll).toHaveBeenCalledTimes(1)
    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBe('stored')
    expect(secrets.secretStatus().restoreAvailable).toBe(false)

    const store = await import('@/server/settings/store')

    expect(store.readSecretsOwned()).toBe(true)
  })
})

describe('secret access restore prompt', () => {
  it('restores keys from the prompt and marks them owned', async () => {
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
    const ready = secrets.secretsReady()

    await until(() => {
      return secrets.secretStatus().prompt !== null
    })

    await secrets.resolveSecretAccess('restore')
    await ready

    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBe('stored')

    expect(secrets.secretStatus()).toMatchObject({
      prompt: null,
      restoreAvailable: false,
      loading: false,
    })

    const store = await import('@/server/settings/store')

    expect(store.readSecretsOwned()).toBe(true)
  })
})

describe('secret access empty keys', () => {
  it('loads no-keys as empty without reading stored items', async () => {
    const getAll = vi.fn(async () => {
      return { OPENROUTER_API_KEY: 'stored' }
    })

    const { backend, probe } = fakeBackend({
      probe: async () => {
        return { state: 'no-keys', names: [] }
      },
      getAll,
    })

    const secrets = await setupInjected(backend)

    await secrets.secretsReady()

    expect(probe).toHaveBeenCalledTimes(1)
    expect(getAll).not.toHaveBeenCalled()

    expect(secrets.secretStatus()).toMatchObject({
      probeState: 'no-keys',
      prompt: null,
      restoreAvailable: false,
      loading: false,
      denied: false,
    })

    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBeNull()
  })
})

describe('secret access denied prompt', () => {
  it('turns a failed probe into a denied status without a modal', async () => {
    const getAll = vi.fn(async () => {
      return {}
    })

    const { backend } = fakeBackend({
      probe: async () => {
        return { state: 'failed', names: [], error: 'keychain login failed' }
      },
      getAll,
    })

    const secrets = await setupInjected(backend)

    await secrets.secretsReady()

    expect(getAll).not.toHaveBeenCalled()

    expect(secrets.secretStatus()).toMatchObject({
      probeState: 'failed',
      denied: true,
      loadError: 'keychain login failed',
      prompt: null,
      loading: false,
    })
  })
})
