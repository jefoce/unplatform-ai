import fs from 'node:fs/promises'
import path from 'node:path'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { fakeBackend, keychainRoot, setPlatform } from './helpers/secrets-access'

const keychainBackendMock = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('@/server/secrets/keychain', () => {
  return { keychainBackend: keychainBackendMock }
})

beforeEach(() => {
  keychainBackendMock.mockReset()
})

describe('secret storage selection', () => {
  it('never probes when the stored choice is a file', async () => {
    vi.resetModules()
    const store = await import('@/server/settings/store')

    store.writeSecretStorage('file')
    const keychain = fakeBackend()

    keychainBackendMock.mockResolvedValue(keychain.backend)
    const secrets = await import('@/server/secrets')

    secrets.__resetSecretsForTests()
    await secrets.secretsReady()

    expect(keychainBackendMock).not.toHaveBeenCalled()
    expect(keychain.probe).not.toHaveBeenCalled()

    expect(secrets.secretStatus()).toMatchObject({
      backend: 'file',
      storage: 'file',
      storageChoice: 'file',
      probeState: 'has-access',
      prompt: null,
      restoreAvailable: false,
      requiresFileConsent: false,
      loading: false,
    })
  })

  it('requires file consent on linux without a secure store', async () => {
    setPlatform('linux')
    keychainBackendMock.mockResolvedValue(null)

    await fs.writeFile(
      path.join(keychainRoot(), 'secrets.json'),
      JSON.stringify({ OPENROUTER_API_KEY: 'stored' }),
      { mode: 0o600 },
    )

    vi.resetModules()
    const secrets = await import('@/server/secrets')

    secrets.__resetSecretsForTests()
    await secrets.secretsReady()

    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBe('stored')

    expect(secrets.secretStatus()).toMatchObject({
      backend: 'file',
      storage: 'file',
      storageChoice: 'system',
      probeState: 'no-secure-store',
      requiresFileConsent: true,
      prompt: null,
      restoreAvailable: false,
      loading: false,
    })

    const failure = secrets.setSecrets({ OPENROUTER_MANAGEMENT_KEY: 'short' })

    await expect(failure).rejects.toMatchObject({ status: 409 })
    await expect(failure).rejects.toThrow('file-storage-required')

    const raw = JSON.parse(
      await fs.readFile(path.join(keychainRoot(), 'secrets.json'), 'utf8'),
    ) as Record<string, unknown>

    expect(raw).toEqual({ OPENROUTER_API_KEY: 'stored' })

    await secrets.switchSecretStorage('file')
    await secrets.setSecrets({ OPENROUTER_MANAGEMENT_KEY: 'short' })

    expect(secrets.secretStatus()).toMatchObject({
      requiresFileConsent: false,
      storageChoice: 'file',
    })

    expect(secrets.getSecret('OPENROUTER_MANAGEMENT_KEY')).toBe('short')
  })
})

describe('secret settings fields', () => {
  it('preserves the engine device and parses old settings files', async () => {
    vi.resetModules()
    const store = await import('@/server/settings/store')

    expect(store.readSecretStorage()).toBe('system')
    expect(store.readSecretsOwned()).toBe(false)

    store.writeEngineDevice({ device: 'cpu' })
    store.writeSecretStorage('file')
    store.writeSecretsOwned(true)

    expect(store.readEngineDevice()).toEqual({ device: 'cpu' })
    expect(store.readSecretStorage()).toBe('file')
    expect(store.readSecretsOwned()).toBe(true)

    store.writeSecretStorage('system')
    expect(store.readEngineDevice()).toEqual({ device: 'cpu' })
    expect(store.readSecretsOwned()).toBe(true)
  })
})
