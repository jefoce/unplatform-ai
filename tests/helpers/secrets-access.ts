import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, vi } from 'vitest'

import { isNonEmptyString } from '@/core/guards'
import { SECRET_NAMES, type SecretName } from '@/core/secret-names'
import type { SecretProbeResult } from '@/core/secrets/keychain-access'
import type { SecretBackend } from '@/server/secrets/types'

const originalPlatform = process.platform

let root = ''

export function keychainRoot(): string {
  return root
}

export function setPlatform(value: NodeJS.Platform): void {
  Object.defineProperty(process, 'platform', { configurable: true, value })
}

export async function until(check: () => boolean): Promise<void> {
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

export interface FakeBackendParams {
  kind?: SecretBackend['kind']
  values?: Partial<Record<SecretName, string>>
  probe?: () => Promise<SecretProbeResult>
  getAll?: () => Promise<Partial<Record<SecretName, string>>>
}

export function fakeBackend(params: FakeBackendParams = {}) {
  const store = new Map<string, string>(Object.entries(params.values ?? {}))

  const getAll = vi.fn(
    params.getAll ??
      (async () => {
        return Object.fromEntries(store)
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

interface MapBackendParams {
  kind?: SecretBackend['kind']
  values?: Partial<Record<SecretName, string>>
}

export function mapBackend(params: MapBackendParams = {}) {
  const store = new Map<string, string>()

  for (const [name, value] of Object.entries(params.values ?? {})) {
    if (isNonEmptyString(value)) {
      store.set(name, value)
    }
  }

  const getAll = async (): Promise<Partial<Record<SecretName, string>>> => {
    const values: Partial<Record<SecretName, string>> = {}

    for (const name of SECRET_NAMES) {
      const value = store.get(name)

      if (isNonEmptyString(value)) {
        values[name] = value
      }
    }

    return values
  }

  const backend: SecretBackend = {
    kind: params.kind ?? 'keychain',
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

  return { backend, store, getAll }
}

export async function setupInjected(backend: SecretBackend, isOwned = true) {
  vi.resetModules()

  if (isOwned) {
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

  for (const name of SECRET_NAMES) {
    vi.stubEnv(name, '')
  }
})

afterEach(async () => {
  setPlatform(originalPlatform)
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await fs.rm(root, { recursive: true, force: true })
})
