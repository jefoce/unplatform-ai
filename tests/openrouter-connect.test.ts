import { createHash } from 'node:crypto'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  cancelOpenRouter,
  connectOpenRouter,
  openRouterStatus,
} from '@/server/connections/openrouter'

const mocks = vi.hoisted(() => {
  return {
    secrets: new Map<string, string | null>(),
    source: null as string | null,
    requiresFileConsent: false,
  }
})

vi.mock('@/server/catalog/model-catalog', () => {
  return { clearModelCatalog: vi.fn() }
})

vi.mock('@/server/secrets', () => {
  return {
    setSecrets: (changes: Record<string, string | null>, isWanted?: () => boolean) => {
      if (isWanted?.() === false) {
        return Promise.reject(new Error('dropped'))
      }

      for (const [name, value] of Object.entries(changes)) {
        mocks.secrets.set(name, value)
      }

      return Promise.resolve()
    },
    secretStatus: () => {
      return {
        requiresFileConsent: mocks.requiresFileConsent,
        keys: { OPENROUTER_API_KEY: { set: false, source: mocks.source, hint: null } },
      }
    },
  }
})

const realFetch = globalThis.fetch
const BODY = { limit: 10, lifetime: '30-days' } as const

let sent: Record<string, string>[] = []

/** Answers for OpenRouter. Visits to the way back stay real. */
function stubOpenRouter(answer: () => Promise<Response>): void {
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (!url.startsWith('https://openrouter.ai/')) {
      return realFetch(url, init)
    }

    sent.push(JSON.parse(String(init?.body)) as Record<string, string>)

    return answer()
  })
}

function replyKey(): Promise<Response> {
  return Promise.resolve(Response.json({ key: 'sk-or-v1-new', user_id: 'user_1' }))
}

async function visit(page: string, answer: Record<string, string>): Promise<string> {
  const back = new URL(new URL(page).searchParams.get('callback_url') ?? '')

  back.search = new URLSearchParams(answer).toString()
  const response = await realFetch(back)

  return response.text()
}

function stateOf(page: string): string {
  return new URL(page).searchParams.get('state') ?? ''
}

beforeEach(() => {
  sent = []
  mocks.secrets.clear()
  mocks.source = null
  mocks.requiresFileConsent = false
  stubOpenRouter(replyKey)
})

afterEach(() => {
  cancelOpenRouter()
  vi.unstubAllGlobals()
})

describe('connect OpenRouter', () => {
  it('suggests a limit and an end, and saves the new key', async () => {
    const page = await connectOpenRouter(BODY)
    const { searchParams } = new URL(page)

    expect(page).toMatch(/^https:\/\/openrouter\.ai\/auth\?/)
    expect(searchParams.get('limit')).toBe('10')
    expect(searchParams.get('expiration')).toBe('30-days')
    expect(searchParams.get('callback_url')).toMatch(/^http:\/\/localhost:4781\d\/callback$/)
    expect(openRouterStatus().isWaiting).toBe(true)

    const text = await visit(page, { code: 'code-1', state: stateOf(page) })

    const challenge = createHash('sha256')
      .update(sent[0]?.code_verifier ?? '')
      .digest('base64url')

    expect(text).toContain('OpenRouter is connected')
    expect(sent[0]?.code).toBe('code-1')
    expect(searchParams.get('code_challenge')).toBe(challenge)
    expect(mocks.secrets.get('OPENROUTER_API_KEY')).toBe('sk-or-v1-new')
    expect(openRouterStatus()).toEqual({ isWaiting: false, error: null, isConnected: true })
  })

  it('suggests no limit when the user wants none', async () => {
    const page = await connectOpenRouter({ limit: null, lifetime: 'never' })

    expect(new URL(page).searchParams.has('limit')).toBe(false)
  })

  it('ignores a visit it did not ask for', async () => {
    const page = await connectOpenRouter(BODY)

    expect(await visit(page, { code: 'code-1', state: 'wrong' })).toContain('no longer active')
    expect(await visit(page, {})).toContain('Nothing was connected')
    expect(sent).toEqual([])
    expect(openRouterStatus().isWaiting).toBe(true)
  })

  it('saves nothing when the user cancels while the key is on its way', async () => {
    const held = Promise.withResolvers<void>()

    stubOpenRouter(async () => {
      await held.promise

      return replyKey()
    })

    const page = await connectOpenRouter(BODY)
    const answer = visit(page, { code: 'code-1', state: stateOf(page) })

    await vi.waitFor(() => {
      expect(sent).toHaveLength(1)
    })

    cancelOpenRouter()
    held.resolve()

    expect(await answer).toContain('no longer active')
    expect(mocks.secrets.size).toBe(0)
  })

  it('says why OpenRouter refused', async () => {
    stubOpenRouter(() => {
      return Promise.resolve(new Response('', { status: 403 }))
    })

    const page = await connectOpenRouter(BODY)

    expect(await visit(page, { code: 'code-1', state: stateOf(page) })).toContain(
      'was not connected',
    )

    expect(openRouterStatus()).toEqual({
      isWaiting: false,
      error: 'OpenRouter refused the sign-in, with status 403',
      isConnected: false,
    })

    expect(mocks.secrets.size).toBe(0)
  })

  it('does not call it connected when the time runs out', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

    try {
      await connectOpenRouter(BODY)
      vi.advanceTimersByTime(10 * 60_000)

      expect(openRouterStatus()).toEqual({ isWaiting: false, error: null, isConnected: false })
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not start when the key could not be saved', async () => {
    mocks.source = 'env'
    await expect(connectOpenRouter(BODY)).rejects.toThrow('is set by environment')

    mocks.source = null
    mocks.requiresFileConsent = true
    await expect(connectOpenRouter(BODY)).rejects.toThrow('file-storage-required')
    expect(openRouterStatus().isWaiting).toBe(false)
  })
})

describe('two OpenRouter sign-ins at once', () => {
  it('leaves only the newest one able to finish', async () => {
    const [first, second] = await Promise.allSettled([
      connectOpenRouter(BODY),
      connectOpenRouter(BODY),
    ])

    expect(first.status).toBe('rejected')
    expect(second.status).toBe('fulfilled')
    expect(openRouterStatus().isWaiting).toBe(true)
  })

  it('stops one that is still starting when the user cancels', async () => {
    const starting = connectOpenRouter(BODY)

    cancelOpenRouter()

    await expect(starting).rejects.toThrow('replaced')
    expect(openRouterStatus()).toEqual({ isWaiting: false, error: null, isConnected: false })
  })

  it('does not report the failure of an attempt that was replaced', async () => {
    const held = Promise.withResolvers<Response>()

    stubOpenRouter(() => {
      return held.promise
    })

    const page = await connectOpenRouter(BODY)
    const answer = visit(page, { code: 'code-1', state: stateOf(page) })

    await vi.waitFor(() => {
      expect(sent).toHaveLength(1)
    })

    await connectOpenRouter(BODY)
    held.resolve(new Response('', { status: 500 }))

    expect(await answer).toContain('no longer active')
    expect(openRouterStatus()).toEqual({ isWaiting: true, error: null, isConnected: false })
  })
})
