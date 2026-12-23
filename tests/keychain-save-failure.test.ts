import { describe, expect, it, vi } from 'vitest'

import type { SecretProbeResult } from '@/core/secrets/keychain-access'

import { fakeBackend, setupInjected } from './helpers/secrets-access'

const TIMEOUT = Symbol('timeout')

async function withinTimeout<T>(promise: Promise<T>): Promise<T | typeof TIMEOUT> {
  return Promise.race([
    promise,
    new Promise<typeof TIMEOUT>((resolve) => {
      setTimeout(() => {
        resolve(TIMEOUT)
      }, 200)
    }),
  ])
}

function settled<T>(promise: Promise<T>): Promise<T | unknown> {
  return promise.then(
    () => {
      return 'resolved'
    },
    (error: unknown) => {
      return error
    },
  )
}

describe('failed key saves', () => {
  it('keeps loaded values, rejects, and releases the lock when the write fails', async () => {
    let probeResult: SecretProbeResult = {
      state: 'has-access',
      names: ['OPENROUTER_API_KEY'],
    }

    const { backend, store } = fakeBackend({
      probe: async () => {
        return probeResult
      },
      getAll: async () => {
        return { OPENROUTER_API_KEY: 'stored-key' }
      },
    })

    backend.set = async () => {
      throw new Error('Keychain access was denied')
    }

    const secrets = await setupInjected(backend)

    await secrets.secretsReady()
    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBe('stored-key')

    probeResult = { state: 'needs-access', names: ['OPENROUTER_API_KEY'] }
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const failure = await withinTimeout(
      settled(secrets.setSecrets({ OPENROUTER_MANAGEMENT_KEY: 'new-key' })),
    )

    expect(failure).not.toBe(TIMEOUT)
    expect(failure).toMatchObject({ status: 500, message: 'Could not save to the keychain' })
    expect(secrets.getSecret('OPENROUTER_API_KEY')).toBe('stored-key')
    expect(secrets.getSecret('OPENROUTER_MANAGEMENT_KEY')).toBeNull()

    expect(secrets.secretStatus()).toMatchObject({
      loading: false,
      loaded: true,
      prompt: null,
      denied: false,
    })

    backend.set = async (name, value) => {
      store.set(name, value)
    }

    const retry = await withinTimeout(
      settled(secrets.setSecrets({ OPENROUTER_MANAGEMENT_KEY: 'next-key' })),
    )

    expect(retry).toBe('resolved')
    expect(secrets.getSecret('OPENROUTER_MANAGEMENT_KEY')).toBe('next-key')
  })
})
