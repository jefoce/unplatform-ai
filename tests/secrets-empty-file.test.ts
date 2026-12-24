import fs from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { keychainRoot, mapBackend, setupInjected } from './helpers/secrets-access'

describe('empty file storage option', () => {
  it('uses keys already in secrets.json instead of clearing the file', async () => {
    const source = mapBackend({
      kind: 'keychain',
      values: { OPENROUTER_API_KEY: 'stored-key' },
    })

    const secrets = await setupInjected(source.backend)

    await secrets.secretsReady()

    await fs.writeFile(path.join(keychainRoot(), 'secrets.json'), '{"OPENROUTER_API_KEY":"old"}', {
      mode: 0o600,
    })

    await secrets.switchSecretStorage('file', { isEmpty: true })

    expect(Object.fromEntries(source.store)).toEqual({ OPENROUTER_API_KEY: 'stored-key' })

    expect(secrets.secretStatus()).toMatchObject({
      backend: 'file',
      storage: 'file',
      storageChoice: 'file',
      loaded: true,
    })

    expect(secrets.secretStatus().keys.OPENROUTER_API_KEY.set).toBe(true)
    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBe('old')

    const fileRaw = JSON.parse(
      await fs.readFile(path.join(keychainRoot(), 'secrets.json'), 'utf8'),
    ) as Record<string, unknown>

    expect(fileRaw).toEqual({ OPENROUTER_API_KEY: 'old' })
  })

  it('creates an empty secrets.json when the file has no keys', async () => {
    const source = mapBackend({
      kind: 'keychain',
      values: { OPENROUTER_API_KEY: 'stored-key' },
    })

    const secrets = await setupInjected(source.backend)

    await secrets.secretsReady()
    await secrets.switchSecretStorage('file', { isEmpty: true })

    const fileRaw = JSON.parse(
      await fs.readFile(path.join(keychainRoot(), 'secrets.json'), 'utf8'),
    ) as Record<string, unknown>

    expect(fileRaw).toEqual({})
    expect(secrets.secretStatus().keys.OPENROUTER_API_KEY.set).toBe(false)
  })

  it('rejects a denied move with 403 so the UI can offer an empty file', async () => {
    const source = mapBackend({ kind: 'keychain' })
    const target = mapBackend({ kind: 'file' })
    const { copyStoredSecrets } = await import('@/server/secrets/move')

    source.backend.getAll = async () => {
      throw new Error('Keychain access was denied')
    }

    await expect(copyStoredSecrets(source.backend, target.backend)).rejects.toMatchObject({
      status: 403,
    })

    expect(Object.fromEntries(target.store)).toEqual({})
  })
})
