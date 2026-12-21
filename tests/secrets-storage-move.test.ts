import { describe, expect, it } from 'vitest'

import { mapBackend } from './helpers/secrets-access'

describe('moveStoredSecrets', () => {
  it('moves every key and clears the old store', async () => {
    const { moveStoredSecrets } = await import('@/server/secrets/move')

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
    const { moveStoredSecrets } = await import('@/server/secrets/move')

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
})

describe('moveStoredSecrets verification and delete failures', () => {
  it('keeps the old store when target verification fails', async () => {
    const { moveStoredSecrets } = await import('@/server/secrets/move')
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
    const { moveStoredSecrets } = await import('@/server/secrets/move')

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
