import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SecretProbeResult } from '@/core/secrets/keychain-access'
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

interface FakeBackendParams {
  kind?: SecretBackend['kind']
  values?: Partial<Record<SecretName, string>>
  probe?: () => Promise<SecretProbeResult>
  getAll?: () => Promise<Partial<Record<SecretName, string>>>
}

function fakeBackend(params: FakeBackendParams = {}) {
  const store = new Map<string, string>(Object.entries(params.values ?? {}))
  const getAll = vi.fn(
    params.getAll ??
      (async () => {
        return Object.fromEntries(store) as Partial<Record<SecretName, string>>
      }),
  )
  const probe = vi.fn(
    params.probe ??
      (async () => {
        return { state: 'has-access' as const, names: [] }
      }),
  )
  const backend: SecretBackend = {
    kind: params.kind ?? 'keychain',
    probe,
    getAll,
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

  return { backend, store, probe, getAll }
}

function setPlatform(value: NodeJS.Platform): void {
  Object.defineProperty(process, 'platform', { configurable: true, value })
}

async function until(check: () => boolean): Promise<void> {
  for (let index = 0; index < 100; index += 1) {
    if (check()) {
      return
    }

    await new Promise((resolve) => {
      setImmediate(resolve)
    })
  }

  throw new Error('condition not met')
}

async function setupInjected(backend: SecretBackend, owned = true) {
  vi.resetModules()

  if (owned) {
    const store = await import('@/server/settings/store')
    store.writeSecretsOwned(true)
  }

  const secrets = await import('@/server/secrets')
  secrets.__resetSecretsForTests()
  secrets.__setSecretsBackendForTests(backend)

  return secrets
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'cf-keychain-access-'))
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

describe('secret access decisions', () => {
  it('maps probe states and prompts to actions', async () => {
    const { decideAccess } = await import('@/server/secrets/access')
    const base = {
      isOwned: true,
      isDismissedRestore: false,
      isDismissedExplain: false,
      os: 'darwin',
    }

    expect(
      decideAccess({
        ...base,
        probe: { state: 'has-access', names: ['OPENROUTER_API_KEY'] },
      }),
    ).toMatchObject({ action: 'read', prompt: null, restoreAvailable: false })

    expect(
      decideAccess({
        ...base,
        probe: { state: 'no-keys', names: [] },
      }),
    ).toMatchObject({ action: 'empty', prompt: null, restoreAvailable: false })

    expect(
      decideAccess({
        ...base,
        probe: { state: 'needs-access', names: ['OPENROUTER_API_KEY'] },
      }),
    ).toMatchObject({
      action: 'prompt',
      prompt: {
        kind: 'explain',
        os: 'darwin',
        names: ['OPENROUTER_API_KEY'],
        keyType: 'system',
      },
    })

    expect(
      decideAccess({
        ...base,
        probe: { state: 'failed', names: [], error: 'denied' },
      }),
    ).toMatchObject({
      action: 'failed',
      denied: true,
      loadError: 'denied',
      prompt: null,
    })

    expect(
      decideAccess({
        ...base,
        os: 'linux',
        probe: { state: 'no-secure-store', names: [] },
      }),
    ).toMatchObject({
      action: 'fallback-file',
      prompt: null,
      requiresFileConsent: true,
      probeState: 'no-secure-store',
    })

    expect(
      decideAccess({
        ...base,
        os: 'darwin',
        probe: { state: 'no-secure-store', names: [] },
      }),
    ).toMatchObject({
      action: 'failed',
      denied: true,
      prompt: null,
      requiresFileConsent: false,
    })
  })

  it('asks to restore unowned keys and suppresses dismissed prompts', async () => {
    const { decideAccess } = await import('@/server/secrets/access')
    const restoreProbe: SecretProbeResult = {
      state: 'has-access',
      names: ['OPENROUTER_API_KEY', 'OPENROUTER_MANAGEMENT_KEY'],
    }
    const base = {
      probe: restoreProbe,
      isOwned: false,
      os: 'darwin',
      isDismissedRestore: false,
      isDismissedExplain: false,
    }

    expect(decideAccess(base)).toMatchObject({
      action: 'prompt',
      restoreAvailable: true,
      prompt: {
        kind: 'restore',
        os: 'darwin',
        names: ['OPENROUTER_API_KEY', 'OPENROUTER_MANAGEMENT_KEY'],
        keyType: 'system',
      },
    })

    expect(decideAccess({ ...base, isDismissedRestore: true })).toMatchObject({
      action: 'unavailable',
      prompt: null,
      restoreAvailable: true,
    })

    expect(
      decideAccess({
        ...base,
        probe: { state: 'needs-access', names: ['OPENROUTER_API_KEY'] },
      }).prompt,
    ).toMatchObject({ kind: 'restore', names: ['OPENROUTER_API_KEY'] })

    expect(
      decideAccess({
        ...base,
        isOwned: true,
        probe: { state: 'needs-access', names: [] },
      }),
    ).toMatchObject({
      action: 'prompt',
      prompt: { kind: 'explain', names: [] },
    })

    expect(
      decideAccess({
        ...base,
        isOwned: true,
        isDismissedExplain: true,
        probe: { state: 'needs-access', names: [] },
      }),
    ).toMatchObject({ action: 'unavailable', prompt: null })
  })
})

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
      return undefined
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
    expect(secrets.secretStatus().prompt).toBeNull()
    expect(secrets.secretStatus().restoreAvailable).toBe(true)
    expect(getAll).not.toHaveBeenCalled()

    await secrets.resolveSecretAccess('restore')

    expect(getAll).toHaveBeenCalledTimes(1)
    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBe('stored')
    expect(secrets.secretStatus().restoreAvailable).toBe(false)

    const store = await import('@/server/settings/store')
    expect(store.readSecretsOwned()).toBe(true)
  })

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
      path.join(root, 'secrets.json'),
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

    const raw = JSON.parse(await fs.readFile(path.join(root, 'secrets.json'), 'utf8')) as Record<
      string,
      unknown
    >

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
