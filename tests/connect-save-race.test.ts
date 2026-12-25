import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { cancelOpenRouter, connectOpenRouter } from '@/server/connections/openrouter'
import { connectR2 } from '@/server/connections/r2'
import { cancelConnect, connectSite } from '@/server/model-sites/connect'
import {
  __resetSecretsForTests,
  __setSecretsBackendForTests,
  getSecret,
  secretsReady,
  setSecrets,
} from '@/server/secrets'
import type { SecretBackend } from '@/server/secrets/types'
import { withLock } from '@/server/sync/lock'

const mocks = vi.hoisted(() => {
  return { probe: vi.fn() }
})

vi.mock('@/server/catalog/model-catalog', () => {
  return { clearModelCatalog: vi.fn() }
})

vi.mock('@/server/storage/s3-store', () => {
  return {
    createS3Store: () => {
      return { testConnection: mocks.probe }
    },
  }
})

const realFetch = globalThis.fetch

const HAND_TYPED = {
  R2_ACCOUNT_ID: 'c'.repeat(32),
  R2_ACCESS_KEY_ID: 'handtypedaccesskey',
  R2_SECRET_ACCESS_KEY: 'hand-typed-secret',
  R2_BUCKET: 'hand-typed-bucket',
}

let calls: string[] = []

function memoryBackend(): SecretBackend {
  const values = new Map<string, string>()

  return {
    kind: 'file',
    getAll: () => {
      return Promise.resolve(Object.fromEntries(values))
    },
    set: (name: string, value: string) => {
      values.set(name, value)

      return Promise.resolve()
    },
    remove: (name: string) => {
      values.delete(name)

      return Promise.resolve()
    },
  } as unknown as SecretBackend
}

function answerOf(url: string): unknown {
  if (url.includes('openrouter.ai')) {
    return { key: 'sk-or-v1-late' }
  }

  if (url.includes('huggingface.co')) {
    return { access_token: 'hf-late', refresh_token: 'hf-refresh', preferred_username: 'ada' }
  }

  if (url.includes('/tokens/verify')) {
    return { success: true, result: { id: 'abcdefghijklmnop1234', status: 'active' } }
  }

  if (url.includes('/accounts?')) {
    return { success: true, result: [{ id: 'a'.repeat(32), name: 'Home' }] }
  }

  return { success: true, result: {} }
}

/** Holds the key storage, as a slow keychain or another save does. */
function holdStorage(): PromiseWithResolvers<void> {
  const held = Promise.withResolvers<void>()

  void withLock('secrets', () => {
    return held.promise
  })

  return held
}

function visit(page: string): Promise<string> {
  const { searchParams } = new URL(page)
  const back = new URL(searchParams.get('callback_url') ?? searchParams.get('redirect_uri') ?? '')

  back.search = new URLSearchParams({
    code: 'code-1',
    state: searchParams.get('state') ?? '',
  }).toString()

  return realFetch(back).then((response) => {
    return response.text()
  })
}

/** Long enough for the sign-in to reach the held storage. */
function reachStorage(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 100)
  })
}

beforeEach(async () => {
  calls = []
  mocks.probe.mockReset().mockResolvedValue({ ok: true })
  __resetSecretsForTests()
  __setSecretsBackendForTests(memoryBackend())
  await secretsReady()

  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`)

    return Promise.resolve(Response.json(answerOf(url)))
  })
})

afterEach(() => {
  cancelOpenRouter()
  cancelConnect()
  vi.unstubAllGlobals()
  __resetSecretsForTests()
})

describe('Cancel while the key waits for the storage', () => {
  it('keeps an OpenRouter key out', async () => {
    const page = await connectOpenRouter({ limit: 10, lifetime: '30-days' })
    const held = holdStorage()
    const answer = visit(page)

    await reachStorage()
    cancelOpenRouter()
    held.resolve()

    expect(await answer).toContain('no longer active')
    expect(getSecret('OPENROUTER_API_KEY')).toBeNull()
  })

  it('keeps a model site sign-in out', async () => {
    const page = await connectSite('huggingface')
    const held = holdStorage()
    const answer = visit(page)

    await reachStorage()
    cancelConnect()
    held.resolve()

    expect(await answer).toContain('no longer active')
    expect(getSecret('HUGGINGFACE_SIGN_IN')).toBeNull()
  })
})

describe('keys saved by hand while R2 is set up', () => {
  it('stay, and the new bucket goes away', async () => {
    mocks.probe.mockImplementation(async () => {
      await setSecrets(HAND_TYPED)

      return { ok: true }
    })

    await expect(connectR2({ token: 'cfut_x', accountId: null })).rejects.toThrow()

    expect(getSecret('R2_BUCKET')).toBe(HAND_TYPED.R2_BUCKET)
    expect(calls.at(-1)).toMatch(/^DELETE .*\/r2\/buckets\/unplatform-ai-/)
  })
})
