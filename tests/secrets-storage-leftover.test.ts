import fs from 'node:fs/promises'
import path from 'node:path'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { SecretName } from '@/core/secret-names'

import { keychainRoot, mapBackend, setupInjected } from './helpers/secrets-access'

const keychainBackendMock = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('@/server/secrets/keychain', () => {
  return { keychainBackend: keychainBackendMock }
})

const KEYS = {
  OPENROUTER_API_KEY: 'key-one',
  OPENROUTER_MANAGEMENT_KEY: 'key-two',
} satisfies Partial<Record<SecretName, string>>

const secretsFile = () => {
  return path.join(keychainRoot(), 'secrets.json')
}

async function readFileKeys(): Promise<unknown> {
  return JSON.parse(await fs.readFile(secretsFile(), 'utf8'))
}

async function writeFileKeys(values: Partial<Record<SecretName, string>>): Promise<void> {
  await fs.writeFile(secretsFile(), JSON.stringify(values), { mode: 0o600 })
}

/** Deletes one key, then fails the next delete and every write. */
function breakAfterFirstDelete(store: ReturnType<typeof mapBackend>): void {
  let removed = 0
  const originalRemove = store.backend.remove

  store.backend.remove = async (name) => {
    if (store.store.has(name)) {
      removed += 1
    }

    if (removed > 1) {
      throw new Error('delete failed')
    }

    await originalRemove(name)
  }

  store.backend.set = async () => {
    throw new Error('write failed')
  }
}

beforeEach(() => {
  keychainBackendMock.mockReset()
})

describe('key move with a broken old store', () => {
  it('keeps every key in the file when the keychain fails halfway through the cleanup', async () => {
    const source = mapBackend({ kind: 'keychain', values: KEYS })
    const secrets = await setupInjected(source.backend)

    await secrets.secretsReady()
    breakAfterFirstDelete(source)
    await secrets.switchSecretStorage('file')

    expect(await readFileKeys()).toEqual(KEYS)

    expect(secrets.secretStatus()).toMatchObject({
      backend: 'file',
      storageChoice: 'file',
      leftover: 'system',
    })
  })

  it('keeps every key in the keychain when the file cannot be cleaned, and cleans it later', async () => {
    await writeFileKeys(KEYS)
    vi.resetModules()
    const { fileBackend } = await import('@/server/secrets/file')
    const source = { ...fileBackend(), remove: vi.fn().mockRejectedValue(new Error('locked')) }
    const target = mapBackend({ kind: 'keychain' })
    const secrets = await setupInjected(source)

    keychainBackendMock.mockResolvedValue(target.backend)
    await secrets.secretsReady()
    await secrets.switchSecretStorage('system')

    expect(Object.fromEntries(target.store)).toEqual(KEYS)
    expect(secrets.secretStatus()).toMatchObject({ backend: 'keychain', leftover: 'file' })

    await secrets.switchSecretStorage('system')

    expect(await readFileKeys()).toEqual({})
    expect(Object.fromEntries(target.store)).toEqual(KEYS)
    expect(secrets.secretStatus().leftover).toBeNull()
  })
})

describe('key move around the saved choice', () => {
  it('leaves both stores as they were when the choice cannot be saved', async () => {
    const source = mapBackend({ kind: 'keychain', values: KEYS })
    const secrets = await setupInjected(source.backend)
    const settings = await import('@/server/settings/store')

    await secrets.secretsReady()

    vi.spyOn(settings, 'writeSecretStorageMove').mockImplementation(() => {
      throw new Error('disk full')
    })

    await expect(secrets.switchSecretStorage('file')).rejects.toThrow('disk full')

    expect(Object.fromEntries(source.store)).toEqual(KEYS)
    expect(await readFileKeys()).toEqual({})
    expect(settings.readSecretStorage()).toBe('system')
  })

  it('starts with every key after an exit right after the choice was saved', async () => {
    await writeFileKeys(KEYS)
    vi.resetModules()
    const settings = await import('@/server/settings/store')

    settings.writeSecretStorageMove('file', 'system')
    const secrets = await import('@/server/secrets')

    secrets.__resetSecretsForTests()
    await secrets.secretsReady()

    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBe('key-one')
    expect(secrets.secretStatus()).toMatchObject({ backend: 'file', leftover: 'system' })
  })

  it('keeps the old copies when the current storage turned out empty', async () => {
    const old = mapBackend({ kind: 'keychain', values: KEYS })

    vi.resetModules()
    const settings = await import('@/server/settings/store')

    settings.writeSecretStorageMove('file', 'system')
    const secrets = await import('@/server/secrets')

    secrets.__resetSecretsForTests()
    keychainBackendMock.mockResolvedValue(old.backend)
    await secrets.secretsReady()

    await expect(secrets.switchSecretStorage('file')).rejects.toMatchObject({ status: 409 })
    expect(Object.fromEntries(old.store)).toEqual(KEYS)
  })
})
