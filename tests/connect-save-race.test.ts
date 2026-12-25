import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { cancelOpenRouter, connectOpenRouter } from '@/server/connections/openrouter'
import { connectR2 } from '@/server/connections/r2'
import { siteToken, storedSignIn } from '@/server/model-sites/access'
import { cancelConnect, connectSite } from '@/server/model-sites/connect'
import {
  __resetSecretsForTests,
  __setSecretsBackendForTests,
  getSecret,
  secretsReady,
  setSecrets,
} from '@/server/secrets'
import type * as SaveModule from '@/server/secrets/save'
import type { SecretBackend } from '@/server/secrets/types'
import { withLock } from '@/server/sync/lock'

const mocks = vi.hoisted(() => {
  return { probe: vi.fn(), onSave: vi.fn() }
})

/** The real storage, which also says when a save was asked for. */
vi.mock('@/server/secrets/save', async (load) => {
  const real = await load<typeof SaveModule>()

  return {
    ...real,
    setSecrets: (...params: Parameters<typeof real.setSecrets>) => {
      const save = real.setSecrets(...params)

      mocks.onSave(params[0])

      return save
    },
  }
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

function visit(page: string, code = 'code-1'): Promise<string> {
  const { searchParams } = new URL(page)
  const back = new URL(searchParams.get('callback_url') ?? searchParams.get('redirect_uri') ?? '')

  back.search = new URLSearchParams({
    code,
    state: searchParams.get('state') ?? '',
  }).toString()

  return realFetch(back).then((response) => {
    return response.text()
  })
}

/** The sign-in asked for its save, which now waits behind the held storage. */
async function reachStorage(): Promise<void> {
  await vi.waitFor(() => {
    expect(mocks.onSave).toHaveBeenCalled()
  })
}

beforeEach(async () => {
  calls = []
  mocks.probe.mockReset().mockResolvedValue({ ok: true })
  __resetSecretsForTests()
  __setSecretsBackendForTests(memoryBackend())
  await secretsReady()
  mocks.onSave.mockReset()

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

interface SiteStub {
  release: () => void

  /** Accounts the site was asked for, in order. */
  seen: string[]
}

/** Each code belongs to one account. `slow` waits for `release` before it gets its token. */
function stubAccounts(slow: string, lifeSeconds: number): SiteStub {
  const held = Promise.withResolvers<void>()
  const seen: string[] = []

  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (url.endsWith('/userinfo')) {
      const account = new Headers(init?.headers).get('authorization')?.replace('Bearer ', '')

      return Response.json({ preferred_username: account })
    }

    const fields = new URLSearchParams(init?.body as URLSearchParams)
    const account = fields.get('code') ?? `${fields.get('refresh_token')}-renewed`

    seen.push(account)

    if (account === slow) {
      await held.promise
    }

    return Response.json({
      access_token: account,
      refresh_token: account,
      expires_in: lifeSeconds,
    })
  })

  return { seen, release: held.resolve }
}

function sawAccount(site: SiteStub, account: string): Promise<void> {
  return vi.waitFor(() => {
    expect(site.seen).toContain(account)
  })
}

describe('two accounts of one model site', () => {
  it('never hand out the token of a cancelled sign-in', async () => {
    const site = stubAccounts('ada', 3600)
    const first = visit(await connectSite('huggingface'), 'ada')

    await sawAccount(site, 'ada')
    await visit(await connectSite('huggingface'), 'ben')
    expect(await siteToken('huggingface')).toBe('ben')

    mocks.onSave.mockReset()
    const held = holdStorage()

    site.release()
    await reachStorage()
    const token = siteToken('huggingface')

    held.resolve()

    expect(await token).toBe('ben')
    expect(await first).toContain('no longer active')
    expect(await siteToken('huggingface')).toBe('ben')
    expect(storedSignIn('huggingface')?.user).toBe('ben')
  })

  it('keep the new one when the old one is renewed at the same time', async () => {
    // Tokens end at once, so every read asks for a new one.
    const site = stubAccounts('ada-renewed', 1)

    await visit(await connectSite('huggingface'), 'ada')
    const renewal = siteToken('huggingface')

    await sawAccount(site, 'ada-renewed')
    const second = visit(await connectSite('huggingface'), 'ben')

    await sawAccount(site, 'ben')

    // The new sign-in either saves now, or waits for the renewal.
    await new Promise((resolve) => {
      setTimeout(resolve, 50)
    })

    site.release()
    await renewal

    expect(await second).toContain('is connected')
    expect(storedSignIn('huggingface')).toMatchObject({ user: 'ben', refreshToken: 'ben' })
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
