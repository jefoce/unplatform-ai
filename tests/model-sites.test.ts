import { createHash } from 'node:crypto'
import http from 'node:http'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as ModelSites from '@/core/model-sites'
import { MODEL_SITE_SIGN_IN, packSignIn, unpackSignIn } from '@/core/model-sites'
import { hasSiteAccess, siteToken, storedSignIn } from '@/server/model-sites/access'
import {
  cancelConnect,
  connectSite,
  disconnect,
  modelSitesStatus,
} from '@/server/model-sites/connect'

const secrets = vi.hoisted(() => {
  return new Map<string, string>()
})

vi.mock('@/core/model-sites', async (load) => {
  const real = await load<typeof ModelSites>()
  const { huggingface, civitai } = real.MODEL_SITE_SIGN_IN

  return {
    ...real,
    MODEL_SITE_SIGN_IN: {
      huggingface: { ...huggingface, clientId: 'hf-app' },
      civitai: { ...civitai, clientId: 'civitai-app' },
    },
  }
})

vi.mock('@/server/secrets', () => {
  return {
    getSecret: (name: string) => {
      return secrets.get(name) ?? null
    },
    setSecrets: (changes: Record<string, string | null>) => {
      for (const [name, value] of Object.entries(changes)) {
        if (value === null) {
          secrets.delete(name)
        } else {
          secrets.set(name, value)
        }
      }

      return Promise.resolve()
    },
    secretStatus: () => {
      return { requiresFileConsent: false }
    },
  }
})

interface Sent {
  url: string
  fields: URLSearchParams
}

let sent: Sent[] = []

/** Every answer of the site in turn. The user page always works. */
function stubSite(...replies: Response[]): void {
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (url.endsWith('userinfo')) {
      return Promise.resolve(Response.json({ preferred_username: 'ada' }))
    }

    sent.push({ url, fields: new URLSearchParams(init?.body as URLSearchParams) })

    return Promise.resolve(replies.shift() ?? new Response('', { status: 500 }))
  })
}

function tokens(access: string, refresh?: string): Response {
  return Response.json({ access_token: access, refresh_token: refresh, expires_in: 3600 })
}

function visit(address: string, host?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = new URL(address)
    const headers = { host: host ?? url.host }

    http
      .get(url, { headers }, (response) => {
        let text = ''

        response.on('data', (chunk: Buffer) => {
          text += chunk.toString()
        })

        response.on('end', () => {
          resolve(`${response.statusCode} ${text}`)
        })
      })
      .on('error', reject)
  })
}

function wayBack(page: string, answer: Record<string, string>): string {
  const { searchParams } = new URL(page)
  const back = new URL(searchParams.get('redirect_uri') ?? '')

  back.search = new URLSearchParams({
    state: searchParams.get('state') ?? '',
    ...answer,
  }).toString()

  return back.href
}

beforeEach(async () => {
  stubSite()
  await disconnect('huggingface')
  await disconnect('civitai')
  secrets.clear()
  sent = []
})

afterEach(() => {
  cancelConnect()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('connect a model site', () => {
  it('goes through the browser and keeps only the refresh token', async () => {
    stubSite(tokens('access-1', 'refresh-1'))
    const page = await connectSite('civitai')
    const { searchParams } = new URL(page)

    expect(page).toContain('https://auth.civitai.com/api/auth/oauth/authorize?')
    expect(searchParams.get('scope')).toBe('5')
    expect(searchParams.get('redirect_uri')).toMatch(/^http:\/\/localhost:4781\d\/callback$/)
    expect(modelSitesStatus().sites[1]?.isWaiting).toBe(true)

    expect(await visit(wayBack(page, { code: 'code-1' }))).toContain('Civitai is connected')

    const verifier = sent[0]?.fields.get('code_verifier') ?? ''
    const challenge = createHash('sha256').update(verifier).digest('base64url')

    expect(searchParams.get('code_challenge')).toBe(challenge)
    expect(sent[0]?.fields.get('code')).toBe('code-1')
    expect(sent[0]?.fields.has('client_secret')).toBe(false)
    expect(await siteToken('civitai')).toBe('access-1')
    expect(storedSignIn('civitai')).toMatchObject({ refreshToken: 'refresh-1', accessToken: null })
    expect(modelSitesStatus().sites[1]).toMatchObject({ isConnected: true, user: 'ada' })
    expect(JSON.stringify(modelSitesStatus())).not.toMatch(/access-1|refresh-1/)
  })

  it('says why the site itself refused', async () => {
    const page = await connectSite('huggingface')

    await visit(wayBack(page, { error: 'invalid_scope' }))
    expect(modelSitesStatus().sites[0]?.error).toContain('not registered there for a permission')
  })

  it('ignores a visitor who does not know the state, or uses another name', async () => {
    stubSite(tokens('access-1', 'refresh-1'))
    const page = await connectSite('huggingface')
    const back = wayBack(page, { code: 'code-1' })

    expect(await visit(wayBack(page, { code: 'x', state: 'guess' }))).toContain('no longer active')
    expect(await visit(back, 'evil.example')).toMatch(/^404/)
    expect(sent).toEqual([])
    expect(await visit(back)).toContain('Hugging Face is connected')
  })

  it('takes a no, and closes the door behind it', async () => {
    const page = await connectSite('civitai')
    const back = wayBack(page, { error: 'access_denied' })

    expect(await visit(back)).toContain('was not connected')
    expect(modelSitesStatus().sites[1]).toMatchObject({ isConnected: false, isWaiting: false })
    await expect(visit(back)).rejects.toThrow()
  })
})

describe('tokens of a connected site', () => {
  const signIn = {
    user: 'ada',
    refreshToken: 'refresh-1',
    accessToken: null,
    expiresAt: null,
    scope: null,
  }

  it('are renewed once for many downloads, and the new refresh token is kept', async () => {
    stubSite(tokens('access-2', 'refresh-2'))
    secrets.set('CIVITAI_SIGN_IN', packSignIn(signIn))

    const all = await Promise.all([
      siteToken('civitai'),
      siteToken('civitai'),
      siteToken('civitai'),
    ])

    expect(all).toEqual(['access-2', 'access-2', 'access-2'])
    expect(sent).toHaveLength(1)
    expect(sent[0]?.fields.get('refresh_token')).toBe('refresh-1')
    expect(storedSignIn('civitai')?.refreshToken).toBe('refresh-2')

    vi.useFakeTimers({ now: Date.now() + 59 * 60_000, toFake: ['Date'] })
    stubSite(tokens('access-3', 'refresh-3'))
    expect(await siteToken('civitai')).toBe('access-3')
  })

  it('end with a clear message, and a pasted token takes over', async () => {
    stubSite(Response.json({ error: 'invalid_grant' }, { status: 400 }))
    secrets.set('HUGGINGFACE_SIGN_IN', packSignIn(signIn))
    secrets.set('HUGGINGFACE_TOKEN', 'hf_pasted')

    await expect(siteToken('huggingface')).rejects.toThrow('Connect again')
    expect(storedSignIn('huggingface')).toBeNull()
    expect(await siteToken('huggingface')).toBe('hf_pasted')
  })

  it('survive a site that is down for a moment', async () => {
    stubSite(new Response('', { status: 503 }))
    secrets.set('CIVITAI_SIGN_IN', packSignIn(signIn))

    await expect(siteToken('civitai')).rejects.toThrow('503')
    expect(hasSiteAccess('civitai')).toBe(true)
  })

  it('are revoked at Hugging Face on disconnect', async () => {
    stubSite(new Response(''))
    secrets.set('HUGGINGFACE_SIGN_IN', packSignIn(signIn))
    await disconnect('huggingface')

    expect(sent[0]?.url).toBe(MODEL_SITE_SIGN_IN.huggingface.revokeUrl)
    expect(sent[0]?.fields.get('token')).toBe('refresh-1')
    expect(hasSiteAccess('huggingface')).toBe(false)
  })

  it('are stored as one word, and a broken value counts as none', () => {
    expect(packSignIn({ ...signIn, user: 'ada lovelace' })).not.toMatch(/\s/)
    expect(unpackSignIn(packSignIn(signIn))).toEqual(signIn)
    expect(unpackSignIn('nonsense')).toBeNull()
  })
})
