import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SecretName } from '@/core/secret-names'
import type { SecretBackend } from '@/server/secrets/types'

const keychainBackendMock = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('@/server/secrets/keychain', () => {
  return { keychainBackend: keychainBackendMock }
})

const originalPlatform = process.platform

let root = ''

function setPlatform(value: NodeJS.Platform): void {
  Object.defineProperty(process, 'platform', { configurable: true, value })
}

interface MapBackendParams {
  kind?: SecretBackend['kind']
  values?: Partial<Record<SecretName, string>>
  isProbeFailing?: boolean
}

function mapBackend(params: MapBackendParams = {}) {
  const store = new Map<string, string>(Object.entries(params.values ?? {}))

  const backend: SecretBackend = {
    kind: params.kind ?? 'keychain',
    probe: async () => {
      return params.isProbeFailing
        ? { state: 'failed', names: [], error: 'probe failed' }
        : { state: 'has-access', names: [] }
    },
    getAll: async () => {
      return Object.fromEntries(store) as Partial<Record<SecretName, string>>
    },
    get: async (name) => {
      return store.get(name) ?? null
    },
    set: async (name, value) => {
      store.set(name, value)
    },
    remove: async (name) => {
      store.delete(name)
    },
  }

  return { backend, store }
}

async function loadInjected(backend: SecretBackend) {
  vi.resetModules()
  const store = await import('@/server/settings/store')
  store.writeSecretsOwned(true)
  const secrets = await import('@/server/secrets')
  secrets.__resetSecretsForTests()
  secrets.__setSecretsBackendForTests(backend)
  await secrets.secretsReady()

  return secrets
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'cf-secrets-storage-'))
  vi.stubEnv('STORAGE_ROOT', root)
  vi.stubEnv('UPAI_SECRETS_BACKEND', '')
  vi.stubEnv('DEMO_FIXTURES', '')
  vi.stubEnv('APP_TOKEN', '')
  vi.stubEnv('APP_TOKEN_FILE', '')
  vi.stubEnv('UPAI_DESKTOP', '')

  for (const name of [
    'OPENROUTER_API_KEY',
    'OPENROUTER_MANAGEMENT_KEY',
    'R2_ACCOUNT_ID',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
    'R2_BUCKET',
    'CUSTOM_ENDPOINT_TOKENS',
  ] as const) {
    vi.stubEnv(name, '')
  }

  keychainBackendMock.mockReset()
})

afterEach(async () => {
  setPlatform(originalPlatform)
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await fs.rm(root, { recursive: true, force: true })
})

describe('moveStoredSecrets', () => {
  it('moves every key and clears the old store', async () => {
    const { moveStoredSecrets } = await import('@/server/secrets/storage')
    const source = mapBackend({
      values: {
        OPENROUTER_API_KEY: 'key-one',
        OPENROUTER_MANAGEMENT_KEY: 'key-two',
      },
    })
    const target = mapBackend()

    await moveStoredSecrets(source.backend, target.backend)

    expect(Object.fromEntries(source.store)).toEqual({})
    expect(Object.fromEntries(target.store)).toEqual({
      OPENROUTER_API_KEY: 'key-one',
      OPENROUTER_MANAGEMENT_KEY: 'key-two',
    })
  })

  it('keeps the old store when a target write fails', async () => {
    const { moveStoredSecrets } = await import('@/server/secrets/storage')
    const source = mapBackend({
      values: {
        OPENROUTER_API_KEY: 'key-one',
        OPENROUTER_MANAGEMENT_KEY: 'key-two',
      },
    })
    const target = mapBackend({ values: { R2_BUCKET: 'old-bucket' } })
    const originalSet = target.backend.set

    target.backend.set = async (name, value) => {
      if (name === 'OPENROUTER_MANAGEMENT_KEY') {
        throw new Error('write failed')
      }

      await originalSet(name, value)
    }

    await expect(moveStoredSecrets(source.backend, target.backend)).rejects.toThrow()

    expect(Object.fromEntries(source.store)).toEqual({
      OPENROUTER_API_KEY: 'key-one',
      OPENROUTER_MANAGEMENT_KEY: 'key-two',
    })
    expect(Object.fromEntries(target.store)).toEqual({ R2_BUCKET: 'old-bucket' })
  })

  it('keeps the old store when target verification fails', async () => {
    const { moveStoredSecrets } = await import('@/server/secrets/storage')
    const source = mapBackend({ values: { OPENROUTER_API_KEY: 'key-one' } })
    const target = mapBackend()
    let readCount = 0
    const originalGetAll = target.backend.getAll

    target.backend.getAll = async () => {
      readCount += 1
      const values = await originalGetAll()

      if (readCount > 1) {
        return { ...values, OPENROUTER_API_KEY: 'wrong' }
      }

      return values
    }

    await expect(moveStoredSecrets(source.backend, target.backend)).rejects.toThrow()

    expect(Object.fromEntries(source.store)).toEqual({ OPENROUTER_API_KEY: 'key-one' })
    expect(Object.fromEntries(target.store)).toEqual({})
  })

  it('restores old entries when deleting from the old store fails', async () => {
    const { moveStoredSecrets } = await import('@/server/secrets/storage')
    const source = mapBackend({
      values: {
        OPENROUTER_API_KEY: 'key-one',
        OPENROUTER_MANAGEMENT_KEY: 'key-two',
      },
    })
    const target = mapBackend()
    const originalRemove = source.backend.remove

    source.backend.remove = async (name) => {
      if (name === 'OPENROUTER_MANAGEMENT_KEY') {
        throw new Error('delete failed')
      }

      await originalRemove(name)
    }

    await expect(moveStoredSecrets(source.backend, target.backend)).rejects.toThrow()

    expect(Object.fromEntries(source.store)).toEqual({
      OPENROUTER_API_KEY: 'key-one',
      OPENROUTER_MANAGEMENT_KEY: 'key-two',
    })
    expect(Object.fromEntries(target.store)).toEqual({})
  })
})

describe('switchSecretStorage', () => {
  it('moves keys to a file and back without touching env keys', async () => {
    vi.stubEnv('OPENROUTER_MANAGEMENT_KEY', 'env-value')
    const source = mapBackend({
      kind: 'keychain',
      values: { OPENROUTER_API_KEY: 'stored-key' },
    })
    const secrets = await loadInjected(source.backend)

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
      await fs.readFile(path.join(root, 'secrets.json'), 'utf8'),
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

  it('keeps the old file and choice when moving back to system fails', async () => {
    const source = mapBackend({
      kind: 'keychain',
      values: { OPENROUTER_API_KEY: 'stored-key' },
    })
    const secrets = await loadInjected(source.backend)

    await secrets.switchSecretStorage('file')

    const target = mapBackend({ kind: 'keychain' })

    target.backend.set = async () => {
      throw new Error('write failed')
    }

    keychainBackendMock.mockResolvedValue(target.backend)

    await expect(secrets.switchSecretStorage('system')).rejects.toThrow()

    const store = await import('@/server/settings/store')
    const fileRaw = JSON.parse(
      await fs.readFile(path.join(root, 'secrets.json'), 'utf8'),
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
    setPlatform('linux')
    keychainBackendMock.mockResolvedValue(null)
    await fs.writeFile(
      path.join(root, 'secrets.json'),
      JSON.stringify({ OPENROUTER_API_KEY: 'stored-key' }),
      { mode: 0o600 },
    )
    vi.resetModules()
    const store = await import('@/server/settings/store')
    store.writeSecretStorage('file')
    const secrets = await import('@/server/secrets')
    secrets.__resetSecretsForTests()
    await secrets.secretsReady()

    await expect(secrets.switchSecretStorage('system')).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining('No secure store'),
    })

    const fileRaw = JSON.parse(
      await fs.readFile(path.join(root, 'secrets.json'), 'utf8'),
    ) as Record<string, unknown>

    expect(store.readSecretStorage()).toBe('file')
    expect(fileRaw).toEqual({ OPENROUTER_API_KEY: 'stored-key' })
  })
})
