import fs from 'node:fs/promises'
import path from 'node:path'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { keychainRoot, mapBackend, setupInjected } from './helpers/secrets-access'

const keychainBackendMock = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('@/server/secrets/keychain', () => {
  return { keychainBackend: keychainBackendMock }
})

beforeEach(() => {
  keychainBackendMock.mockReset()
})

describe('switchSecretStorage', () => {
  it('moves keys to a file and back without touching env keys', async () => {
    vi.stubEnv('OPENROUTER_MANAGEMENT_KEY', 'env-value')

    expect(process.env.OPENROUTER_MANAGEMENT_KEY).toBe('env-value')

    const source = mapBackend({
      kind: 'keychain',
      values: { OPENROUTER_API_KEY: 'stored-key' },
    })

    const secrets = await setupInjected(source.backend)

    await secrets.secretsReady()

    expect(process.env.OPENROUTER_MANAGEMENT_KEY).toBe('env-value')

    expect(secrets.secretStatus().keys.OPENROUTER_MANAGEMENT_KEY.source).toBe('env')

    await secrets.switchSecretStorage('file')

    expect(Object.fromEntries(source.store)).toEqual({})

    expect(secrets.secretStatus()).toMatchObject({
      backend: 'file',
      storage: 'file',
      storageChoice: 'file',
      requiresFileConsent: false,
      prompt: null,
      restoreAvailable: false,
    })

    expect(secrets.secretStatus().keys.OPENROUTER_API_KEY.source).toBe('file')
    expect(secrets.secretStatus().keys.OPENROUTER_MANAGEMENT_KEY.source).toBe('env')

    const fileRaw = JSON.parse(
      await fs.readFile(path.join(keychainRoot(), 'secrets.json'), 'utf8'),
    ) as Record<string, unknown>

    expect(fileRaw).toEqual({ OPENROUTER_API_KEY: 'stored-key' })

    const store = await import('@/server/settings/store')

    expect(store.readSecretStorage()).toBe('file')

    const target = mapBackend({ kind: 'keychain' })

    keychainBackendMock.mockResolvedValue(target.backend)

    await secrets.switchSecretStorage('system')

    expect(Object.fromEntries(target.store)).toEqual({ OPENROUTER_API_KEY: 'stored-key' })
    expect(store.readSecretStorage()).toBe('system')

    expect(secrets.secretStatus()).toMatchObject({
      backend: 'keychain',
      storage: 'system',
      storageChoice: 'system',
      requiresFileConsent: false,
      prompt: null,
      restoreAvailable: false,
    })

    expect(secrets.secretStatus().keys.OPENROUTER_MANAGEMENT_KEY.source).toBe('env')
  })
})

describe('switchSecretStorage cycles', () => {
  it('switches back and forth three times with keys present', async () => {
    const source = mapBackend({
      kind: 'keychain',
      values: { OPENROUTER_API_KEY: 'stored-key' },
    })

    const target = mapBackend({ kind: 'keychain' })
    const secrets = await setupInjected(source.backend)
    const store = await import('@/server/settings/store')

    keychainBackendMock.mockResolvedValue(target.backend)
    await secrets.secretsReady()

    for (let index = 0; index < 3; index += 1) {
      await secrets.switchSecretStorage('file')

      expect(Object.fromEntries(source.store)).toEqual({})
      expect(Object.fromEntries(target.store)).toEqual({})

      const fileRaw = JSON.parse(
        await fs.readFile(path.join(keychainRoot(), 'secrets.json'), 'utf8'),
      ) as Record<string, unknown>

      expect(fileRaw).toEqual({ OPENROUTER_API_KEY: 'stored-key' })
      expect(store.readSecretStorage()).toBe('file')

      expect(secrets.secretStatus()).toMatchObject({
        backend: 'file',
        storage: 'file',
        storageChoice: 'file',
      })

      expect(secrets.secretStatus().keys.OPENROUTER_API_KEY.set).toBe(true)

      await secrets.switchSecretStorage('system')

      expect(Object.fromEntries(target.store)).toEqual({ OPENROUTER_API_KEY: 'stored-key' })
      expect(Object.fromEntries(source.store)).toEqual({})

      const fileAfter = JSON.parse(
        await fs.readFile(path.join(keychainRoot(), 'secrets.json'), 'utf8'),
      ) as Record<string, unknown>

      expect(fileAfter).toEqual({})
      expect(store.readSecretStorage()).toBe('system')

      expect(secrets.secretStatus()).toMatchObject({
        backend: 'keychain',
        storage: 'system',
        storageChoice: 'system',
      })

      expect(secrets.secretStatus().keys.OPENROUTER_API_KEY.set).toBe(true)
    }
  })

  it('switches back and forth three times with no keys', async () => {
    const source = mapBackend({ kind: 'keychain' })
    const target = mapBackend({ kind: 'keychain' })
    const secrets = await setupInjected(source.backend)
    const store = await import('@/server/settings/store')

    keychainBackendMock.mockResolvedValue(target.backend)
    await secrets.secretsReady()

    for (let index = 0; index < 3; index += 1) {
      await secrets.switchSecretStorage('file')

      expect(store.readSecretStorage()).toBe('file')

      expect(secrets.secretStatus()).toMatchObject({
        backend: 'file',
        storage: 'file',
        storageChoice: 'file',
      })

      expect(secrets.secretStatus().keys.OPENROUTER_API_KEY.set).toBe(false)

      await secrets.switchSecretStorage('system')

      expect(store.readSecretStorage()).toBe('system')

      expect(secrets.secretStatus()).toMatchObject({
        backend: 'keychain',
        storage: 'system',
        storageChoice: 'system',
      })

      expect(secrets.secretStatus().keys.OPENROUTER_API_KEY.set).toBe(false)
      expect(Object.fromEntries(target.store)).toEqual({})
    }
  })
})

describe('switchSecretStorage failures', () => {
  it('keeps the old file and choice when moving back to system fails', async () => {
    const source = mapBackend({
      kind: 'keychain',
      values: { OPENROUTER_API_KEY: 'stored-key' },
    })

    const secrets = await setupInjected(source.backend)

    await secrets.secretsReady()
    await secrets.switchSecretStorage('file')

    const target = mapBackend({ kind: 'keychain' })

    target.backend.set = async () => {
      throw new Error('write failed')
    }

    keychainBackendMock.mockResolvedValue(target.backend)

    await expect(secrets.switchSecretStorage('system')).rejects.toThrow()

    const store = await import('@/server/settings/store')

    const fileRaw = JSON.parse(
      await fs.readFile(path.join(keychainRoot(), 'secrets.json'), 'utf8'),
    ) as Record<string, unknown>

    expect(store.readSecretStorage()).toBe('file')
    expect(fileRaw).toEqual({ OPENROUTER_API_KEY: 'stored-key' })

    expect(secrets.secretStatus()).toMatchObject({
      backend: 'file',
      storage: 'file',
      storageChoice: 'file',
    })
  })

  it('rejects switching to system on linux without a secure store', async () => {
    keychainBackendMock.mockResolvedValue(null)

    await fs.writeFile(
      path.join(keychainRoot(), 'secrets.json'),
      JSON.stringify({ OPENROUTER_API_KEY: 'stored-key' }),
      { mode: 0o600 },
    )

    vi.resetModules()
    const store = await import('@/server/settings/store')

    store.writeSecretStorage('file')
    const secrets = await import('@/server/secrets')

    secrets.__resetSecretsForTests()
    await secrets.secretsReady({ platform: 'linux' })

    await expect(secrets.switchSecretStorage('system')).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining('No secure store'),
    })

    const fileRaw = JSON.parse(
      await fs.readFile(path.join(keychainRoot(), 'secrets.json'), 'utf8'),
    ) as Record<string, unknown>

    expect(store.readSecretStorage()).toBe('file')
    expect(fileRaw).toEqual({ OPENROUTER_API_KEY: 'stored-key' })
  })
})
