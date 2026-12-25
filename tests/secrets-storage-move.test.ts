import { describe, expect, it } from 'vitest'

import { mapBackend } from './helpers/secrets-access'

describe('copyStoredSecrets', () => {
  it('copies every key and leaves the old store alone', async () => {
    const { copyStoredSecrets } = await import('@/server/secrets/move')

    const source = mapBackend({
      values: {
        OPENROUTER_API_KEY: 'key-one',
        OPENROUTER_MANAGEMENT_KEY: 'key-two',
      },
    })

    const target = mapBackend()

    await copyStoredSecrets(source.backend, target.backend)

    expect(Object.fromEntries(source.store)).toEqual({
      OPENROUTER_API_KEY: 'key-one',
      OPENROUTER_MANAGEMENT_KEY: 'key-two',
    })

    expect(Object.fromEntries(target.store)).toEqual({
      OPENROUTER_API_KEY: 'key-one',
      OPENROUTER_MANAGEMENT_KEY: 'key-two',
    })
  })

  it('keeps the old store when a target write fails', async () => {
    const { copyStoredSecrets } = await import('@/server/secrets/move')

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

    await expect(copyStoredSecrets(source.backend, target.backend)).rejects.toThrow()

    expect(Object.fromEntries(source.store)).toEqual({
      OPENROUTER_API_KEY: 'key-one',
      OPENROUTER_MANAGEMENT_KEY: 'key-two',
    })

    expect(Object.fromEntries(target.store)).toEqual({ R2_BUCKET: 'old-bucket' })
  })
})

describe('copyStoredSecrets verification', () => {
  it('keeps the old store when target verification fails', async () => {
    const { copyStoredSecrets } = await import('@/server/secrets/move')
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

    await expect(copyStoredSecrets(source.backend, target.backend)).rejects.toThrow()

    expect(Object.fromEntries(source.store)).toEqual({ OPENROUTER_API_KEY: 'key-one' })
    expect(Object.fromEntries(target.store)).toEqual({})
  })

  it('puts the target back on undo', async () => {
    const { copyStoredSecrets } = await import('@/server/secrets/move')
    const source = mapBackend({ values: { OPENROUTER_API_KEY: 'key-one' } })

    const target = mapBackend({
      values: { OPENROUTER_API_KEY: 'older-key', R2_BUCKET: 'old-bucket' },
    })

    const copy = await copyStoredSecrets(source.backend, target.backend)

    await copy.undo()

    expect(Object.fromEntries(target.store)).toEqual({
      OPENROUTER_API_KEY: 'older-key',
      R2_BUCKET: 'old-bucket',
    })
  })
})

describe('clearStoredSecrets', () => {
  it('keeps deleting after one key fails and reports what is left', async () => {
    const { clearStoredSecrets } = await import('@/server/secrets/move')

    const source = mapBackend({
      values: {
        OPENROUTER_API_KEY: 'key-one',
        OPENROUTER_MANAGEMENT_KEY: 'key-two',
      },
    })

    const originalRemove = source.backend.remove

    source.backend.remove = async (name) => {
      if (name === 'OPENROUTER_API_KEY') {
        throw new Error('delete failed')
      }

      await originalRemove(name)
    }

    expect(await clearStoredSecrets(source.backend)).toBe(false)
    expect(Object.fromEntries(source.store)).toEqual({ OPENROUTER_API_KEY: 'key-one' })
  })

  it('trusts the read back when a delete works but reports an error', async () => {
    const { clearStoredSecrets } = await import('@/server/secrets/move')
    const source = mapBackend({ values: { OPENROUTER_API_KEY: 'key-one' } })
    const originalRemove = source.backend.remove

    source.backend.remove = async (name) => {
      await originalRemove(name)

      throw new Error('timed out')
    }

    expect(await clearStoredSecrets(source.backend)).toBe(true)
  })

  it('reports leftovers when the read back fails', async () => {
    const { clearStoredSecrets } = await import('@/server/secrets/move')
    const source = mapBackend({ values: { OPENROUTER_API_KEY: 'key-one' } })

    source.backend.getAll = async () => {
      throw new Error('read failed')
    }

    expect(await clearStoredSecrets(source.backend)).toBe(false)
  })
})
