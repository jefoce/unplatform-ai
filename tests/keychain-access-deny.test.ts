import { describe, expect, it, vi } from 'vitest'

import type { SecretProbeResult } from '@/core/secrets/keychain-access'

import { fakeBackend, setupInjected, until } from './helpers/secrets-access'

describe('secret access retry cases', () => {
  it('blocks after a denied read until an explicit reload succeeds', async () => {
    let isAllowed = false

    const getAll = vi.fn(async () => {
      if (!isAllowed) {
        throw new Error('access denied')
      }

      return { OPENROUTER_API_KEY: 'stored' }
    })

    let probeResult: SecretProbeResult = { state: 'needs-access', names: [] }

    const { backend, probe } = fakeBackend({
      probe: async () => {
        return probeResult
      },
      getAll,
    })

    const secrets = await setupInjected(backend)
    const ready = secrets.secretsReady()

    await until(() => {
      return secrets.secretStatus().prompt !== null
    })

    vi.spyOn(console, 'error').mockImplementation(() => {})
    await secrets.resolveSecretAccess('continue')
    await ready

    expect(secrets.secretStatus()).toMatchObject({
      denied: true,
      prompt: null,
      loading: false,
      loadError: 'Keychain access was denied or timed out',
    })

    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBeNull()

    isAllowed = true
    probeResult = { state: 'has-access', names: [] }
    await secrets.reloadSecrets()

    expect(probe).toHaveBeenCalledTimes(2)
    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBe('stored')

    expect(secrets.secretStatus()).toMatchObject({
      denied: false,
      loadError: null,
      prompt: null,
    })
  })

  it('suppresses the explain prompt after not-now for the session', async () => {
    const { backend } = fakeBackend({
      probe: async () => {
        return { state: 'needs-access', names: [] }
      },
    })

    const secrets = await setupInjected(backend)
    const ready = secrets.secretsReady()

    await until(() => {
      return secrets.secretStatus().prompt !== null
    })

    await secrets.resolveSecretAccess('not-now')
    await ready

    expect(secrets.secretStatus()).toMatchObject({
      prompt: null,
      loading: false,
    })

    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBeNull()

    await secrets.reloadSecrets()
    expect(secrets.secretStatus().prompt).toBeNull()
    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBeNull()
  })
})

describe('secret access after deny', () => {
  it('reads again on continue and shows the denied state after a second deny', async () => {
    let isAllowed = false

    const getAll = vi.fn(async () => {
      if (!isAllowed) {
        throw new Error('access denied')
      }

      return { OPENROUTER_API_KEY: 'stored' }
    })

    const { backend, probe } = fakeBackend({
      probe: async () => {
        return { state: 'needs-access', names: [] }
      },
      getAll,
    })

    const secrets = await setupInjected(backend)

    vi.spyOn(console, 'error').mockImplementation(() => {})

    let ready = secrets.secretsReady()

    await until(() => {
      return secrets.secretStatus().prompt !== null
    })

    await secrets.resolveSecretAccess('continue')
    await ready

    expect(getAll).toHaveBeenCalledTimes(1)

    expect(secrets.secretStatus()).toMatchObject({
      denied: true,
      prompt: null,
      loadError: 'Keychain access was denied or timed out',
    })

    await secrets.reloadSecrets()

    expect(probe).toHaveBeenCalledTimes(2)

    expect(secrets.secretStatus()).toMatchObject({
      denied: false,
      prompt: { kind: 'explain', names: [] },
      loading: true,
    })

    ready = secrets.secretsReady()
    await secrets.resolveSecretAccess('continue')
    await ready

    expect(getAll).toHaveBeenCalledTimes(2)

    expect(secrets.secretStatus()).toMatchObject({
      denied: true,
      prompt: null,
      loadError: 'Keychain access was denied or timed out',
    })

    await secrets.reloadSecrets()

    expect(probe).toHaveBeenCalledTimes(3)
    expect(secrets.secretStatus().prompt).toMatchObject({ kind: 'explain', names: [] })

    isAllowed = true
    ready = secrets.secretsReady()
    await secrets.resolveSecretAccess('continue')
    await ready

    expect(getAll).toHaveBeenCalledTimes(3)
    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBe('stored')

    expect(secrets.secretStatus()).toMatchObject({
      denied: false,
      prompt: null,
      loadError: null,
    })
  })
})

describe('secret access repeated probe', () => {
  it('returns to the explain prompt when a retry probe still needs access', async () => {
    const getAll = vi.fn(async () => {
      throw new Error('access denied')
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

    vi.spyOn(console, 'error').mockImplementation(() => {})
    await secrets.resolveSecretAccess('continue')
    await ready

    expect(secrets.secretStatus()).toMatchObject({
      denied: true,
      prompt: null,
      loading: false,
    })

    await secrets.reloadSecrets()

    expect(probe).toHaveBeenCalledTimes(2)
    expect(getAll).toHaveBeenCalledTimes(1)

    expect(secrets.secretStatus()).toMatchObject({
      denied: false,
      loadError: null,
      prompt: { kind: 'explain', names: ['OPENROUTER_API_KEY'] },
      loading: true,
    })
  })
})
