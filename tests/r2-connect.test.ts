import { createHash } from 'node:crypto'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { R2_TOKEN_URL } from '@/core/api/connections'
import { R2_NAMES } from '@/core/secret-names'
import { connectR2 } from '@/server/connections/r2'

const TOKEN = 'cfut_test-token'
const HOME = { id: 'a'.repeat(32), name: 'Home' }
const WORK = { id: 'b'.repeat(32), name: 'Work' }

const mocks = vi.hoisted(() => {
  return { secrets: {}, probe: vi.fn(), configs: [] as unknown[] }
})

vi.mock('node:timers/promises', () => {
  return { setTimeout: vi.fn() }
})

vi.mock('@/server/catalog/model-catalog', () => {
  return { clearModelCatalog: vi.fn() }
})

vi.mock('@/server/storage/s3-store', () => {
  return {
    createS3Store: (config: unknown) => {
      mocks.configs.push(config)

      return { testConnection: mocks.probe }
    },
  }
})

vi.mock('@/server/secrets', () => {
  return {
    getSecret: (name: string) => {
      return new Map(Object.entries(mocks.secrets)).get(name) ?? null
    },
    setSecrets: (changes: Record<string, string>) => {
      mocks.secrets = changes

      return Promise.resolve()
    },
    secretStatus: () => {
      const empty = { set: false, source: null, hint: null }

      return {
        requiresFileConsent: false,
        keys: Object.fromEntries(
          R2_NAMES.map((name) => {
            return [name, empty]
          }),
        ),
      }
    },
  }
})

interface Call {
  method: string
  path: string
  body: unknown
  auth: string | null
}

interface CloudflareOptions {
  accounts?: unknown[]

  /** Answers of the account list, page by page. */
  pages?: unknown[][]
  isDeleteRefused?: boolean
  createError?: { code: number; message: string }
}

let calls: Call[] = []

function ok(result: unknown): Response {
  return Response.json({ success: true, errors: [], result })
}

function stubCloudflare(options: CloudflareOptions = {}): void {
  const { accounts = [HOME], createError, isDeleteRefused = false } = options
  const pages = options.pages ?? [accounts]

  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const path = url.replace('https://api.cloudflare.com/client/v4', '')
    const method = init.method ?? 'GET'

    calls.push({
      method,
      path,
      body: init.body === undefined ? null : JSON.parse(String(init.body)),
      auth: new Headers(init.headers).get('authorization'),
    })

    if (path === '/user/tokens/verify') {
      return Promise.resolve(ok({ id: 'token-id', status: 'active' }))
    }

    if (path.startsWith('/accounts?')) {
      const page = Number(new URLSearchParams(path.split('?')[1]).get('page'))

      return Promise.resolve(ok(pages[page - 1] ?? []))
    }

    if (method === 'DELETE' && isDeleteRefused) {
      return Promise.resolve(Response.json({ success: false }, { status: 409 }))
    }

    if (method === 'POST' && createError !== undefined) {
      return Promise.resolve(
        Response.json({ success: false, errors: [createError], result: null }, { status: 403 }),
      )
    }

    return Promise.resolve(ok({}))
  })
}

function methods(): string[] {
  return calls.map((call) => {
    return call.method
  })
}

beforeEach(() => {
  calls = []
  mocks.secrets = {}
  mocks.configs = []
  mocks.probe.mockReset().mockResolvedValue({ ok: true })
  stubCloudflare()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('connect Cloudflare R2', () => {
  it('opens a form with only the R2 permission', () => {
    const { origin, searchParams } = new URL(R2_TOKEN_URL)

    expect(origin).toBe('https://dash.cloudflare.com')

    expect(JSON.parse(searchParams.get('permissionGroupKeys') ?? '')).toEqual([
      { key: 'workers_r2', type: 'edit' },
    ])
  })

  it('makes a bucket of its own and saves keys that work', async () => {
    mocks.probe.mockResolvedValueOnce({ ok: false, error: 'Unauthorized' })

    await expect(connectR2({ token: TOKEN, accountId: null })).resolves.toEqual({
      status: 'connected',
    })

    expect(mocks.probe).toHaveBeenCalledTimes(2)

    expect(mocks.secrets).toEqual({
      R2_ACCOUNT_ID: HOME.id,
      R2_ACCESS_KEY_ID: 'token-id',
      R2_SECRET_ACCESS_KEY: createHash('sha256').update(TOKEN).digest('hex'),
      R2_BUCKET: expect.stringMatching(/^unplatform-ai-[a-f0-9]{6}$/) as string,
    })

    expect(JSON.stringify(mocks.secrets)).not.toContain(TOKEN)

    expect(
      new Set(
        calls.map((call) => {
          return call.auth
        }),
      ),
    ).toEqual(new Set([`Bearer ${TOKEN}`]))

    expect(methods()).not.toContain('DELETE')
  })

  it('cleans up old references and keeps the default rule for unfinished uploads', async () => {
    await connectR2({ token: TOKEN, accountId: null })

    const rules = calls.find((call) => {
      return call.method === 'PUT'
    })

    expect(rules?.path).toMatch(/\/r2\/buckets\/unplatform-ai-[a-f0-9]{6}\/lifecycle$/)

    expect(rules?.body).toMatchObject({
      rules: [
        {
          conditions: { prefix: 'refs/' },
          deleteObjectsTransition: { condition: { type: 'Age', maxAge: 2_592_000 } },
        },
        { abortMultipartUploadsTransition: { condition: { type: 'Age', maxAge: 604_800 } } },
      ],
    })
  })
})

describe('connect Cloudflare R2, when something is missing', () => {
  it('asks which account to use before it makes anything', async () => {
    stubCloudflare({ accounts: [HOME, WORK] })

    await expect(connectR2({ token: TOKEN, accountId: null })).resolves.toEqual({
      status: 'choose-account',
      accounts: [HOME, WORK],
    })

    expect(methods()).toEqual(['GET', 'GET'])

    await connectR2({ token: TOKEN, accountId: WORK.id })
    expect(mocks.secrets).toMatchObject({ R2_ACCOUNT_ID: WORK.id })
  })

  it('sends the user to the page that turns R2 on', async () => {
    stubCloudflare({ createError: { code: 10_042, message: 'Please enable R2' } })

    await expect(connectR2({ token: TOKEN, accountId: null })).resolves.toEqual({
      status: 'turned-off',
      url: `https://dash.cloudflare.com/${HOME.id}/r2/overview`,
    })

    expect(mocks.secrets).toEqual({})
  })

  it('removes its own new bucket when the keys do not work', async () => {
    mocks.probe.mockResolvedValue({ ok: false, error: 'SignatureDoesNotMatch' })

    await expect(connectR2({ token: TOKEN, accountId: null })).rejects.toThrow('test file')

    const created = calls.find((call) => {
      return call.method === 'POST'
    })

    const { name } = created?.body as { name: string }

    expect(calls.at(-1)).toMatchObject({
      method: 'DELETE',
      path: `/accounts/${HOME.id}/r2/buckets/${name}`,
    })

    expect(mocks.secrets).toEqual({})
  })

  it('refuses an account token, a token without accounts and a refused token', async () => {
    await expect(connectR2({ token: 'cfat_x', accountId: null })).rejects.toThrow('account token')
    expect(calls).toEqual([])

    stubCloudflare({ accounts: [] })
    await expect(connectR2({ token: TOKEN, accountId: null })).rejects.toThrow('no account')

    stubCloudflare({ createError: { code: 10_000, message: 'Authentication error' } })
    await expect(connectR2({ token: TOKEN, accountId: null })).rejects.toThrow('refused this token')
  })
})

describe('connect Cloudflare R2 twice', () => {
  it('makes one bucket for two requests with the same token', async () => {
    const body = { token: TOKEN, accountId: null }

    await expect(Promise.all([connectR2(body), connectR2(body)])).resolves.toEqual([
      { status: 'connected' },
      { status: 'connected' },
    ])

    expect(
      methods().filter((method) => {
        return method === 'POST'
      }),
    ).toHaveLength(1)

    expect(mocks.probe).toHaveBeenCalledTimes(1)
  })

  it('never replaces a connection with another token', async () => {
    await connectR2({ token: TOKEN, accountId: null })
    const saved = { ...mocks.secrets }

    await expect(connectR2({ token: 'cfut_other', accountId: null })).rejects.toThrow('already')
    expect(mocks.secrets).toEqual(saved)
  })

  it('does not pass off another account as connected', async () => {
    stubCloudflare({ accounts: [HOME, WORK] })

    const [home, work] = await Promise.allSettled([
      connectR2({ token: TOKEN, accountId: HOME.id }),
      connectR2({ token: TOKEN, accountId: WORK.id }),
    ])

    expect(home.status).toBe('fulfilled')
    expect(work.status).toBe('rejected')
    expect(mocks.secrets).toMatchObject({ R2_ACCOUNT_ID: HOME.id })
  })

  it('names a new bucket it could not remove', async () => {
    stubCloudflare({ isDeleteRefused: true })
    mocks.probe.mockResolvedValue({ ok: false, error: 'AccessDenied' })

    await expect(connectR2({ token: TOKEN, accountId: null })).rejects.toThrow(
      /bucket unplatform-ai-[a-f0-9]{6} could not be removed/,
    )
  })

  it('reads every page of accounts', async () => {
    const accounts = Array.from({ length: 50 }, (_, index) => {
      return { id: String(index).padStart(32, '0'), name: `Account ${index}` }
    })

    stubCloudflare({ pages: [accounts, [WORK]] })

    await connectR2({ token: TOKEN, accountId: WORK.id })
    expect(mocks.secrets).toMatchObject({ R2_ACCOUNT_ID: WORK.id })
  })
})
