import { readFileSync } from 'node:fs'

import { isNil } from 'lodash-es'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  answerOf,
  canOpenTermsUrl,
  MlxTermsBodySchema,
  TERMS_HOSTS,
  termsOfCard,
  termsParts,
} from '@/core/mlx/repo-terms'
import { packSignIn } from '@/core/model-sites'
import { acceptTerms, readTerms } from '@/server/mlx/repo-terms'

const REPO = 'owner/lora'

let token: string | null = 'hf_test'
let signInScope: string | null = null

vi.mock('@/server/secrets', () => {
  return {
    getSecret: (name: string) => {
      if (name === 'HUGGINGFACE_TOKEN') {
        return token
      }

      if (name === 'HUGGINGFACE_SIGN_IN' && !isNil(signInScope)) {
        return packSignIn({
          user: 'ada',
          refreshToken: null,
          accessToken: 'hf_test',
          expiresAt: Date.now() + 3_600_000,
          scope: signInScope,
        })
      }

      return null
    },
  }
})

interface Asked {
  url: string
  auth: string | null
  body: unknown
}

let asked: Asked[] = []

interface SiteAnswers {
  card?: Record<string, unknown>

  /** Error text of every access check in turn. Null is access. */
  access: (string | null)[]
  askStatus?: number
}

function refusal(message: string): Response {
  const status = token === null ? 401 : 403

  return new Response('', { status, headers: { 'x-error-message': message } })
}

function stubHub(site: SiteAnswers): void {
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (url.endsWith('/ask-access')) {
      const auth = new Headers(init?.headers).get('authorization')

      asked.push({ url, auth, body: JSON.parse(String(init?.body)) })

      const headers = { 'x-error-message': 'Bad answer' }

      return Promise.resolve(new Response(null, { status: site.askStatus ?? 303, headers }))
    }

    if (url.endsWith('/auth-check')) {
      const message = site.access.length > 1 ? site.access.shift() : site.access[0]

      return Promise.resolve(isNil(message) ? new Response('{}') : refusal(message))
    }

    return Promise.resolve(
      Response.json({ id: REPO, sha: 'a'.repeat(40), gated: 'auto', cardData: site.card ?? {} }),
    )
  })
}

const CLOSED = 'Access to model owner/lora is restricted and you are not in the authorized list.'

function agree(answers: Record<string, string | boolean> = {}) {
  return acceptTerms({ repoId: REPO, hasAgreed: true, answers })
}

beforeEach(() => {
  token = 'hf_test'
  signInScope = null
  asked = []
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('terms of a repo', () => {
  it('tells access, a missing account, a waiting request and a no apart', async () => {
    stubHub({ access: [null] })
    expect((await readTerms(REPO)).state).toBe('granted')

    stubHub({ access: [CLOSED] })
    expect((await readTerms(REPO)).state).toBe('open')

    stubHub({ access: ['Your request to access model x is awaiting approval.'] })
    expect((await readTerms(REPO)).state).toBe('pending')

    stubHub({ access: ['Your request to access model x has been rejected by the authors.'] })
    expect((await readTerms(REPO)).state).toBe('rejected')

    token = null
    stubHub({ access: [CLOSED] })
    expect((await readTerms(REPO)).state).toBe('sign-in')
  })

  it('reads the card of an author who asks no questions', async () => {
    stubHub({ card: { license: 'other', extra_gated_prompt: 'Be kind.' }, access: [CLOSED] })

    expect(await readTerms(REPO)).toMatchObject({ text: ['Be kind.'], fields: [], isOnPage: false })
  })

  it('asks once, with the token, and waits for the access', async () => {
    stubHub({ access: [CLOSED, CLOSED, null] })

    expect((await agree()).state).toBe('granted')

    expect(asked).toEqual([
      { url: `https://huggingface.co/${REPO}/ask-access`, auth: 'Bearer hf_test', body: {} },
    ])
  })

  it('never asks when access is there, or without a yes', async () => {
    stubHub({ access: [null] })
    await agree()

    expect(asked).toEqual([])

    expect(
      MlxTermsBodySchema.safeParse({ repoId: REPO, hasAgreed: false, answers: {} }).success,
    ).toBe(false)

    expect(
      MlxTermsBodySchema.safeParse({ repoId: 'a/b/../c', hasAgreed: true, answers: {} }).success,
    ).toBe(false)
  })

  it('sends only what the author asks, and all of it', async () => {
    const card = { extra_gated_fields: { Company: 'text', 'I agree': 'checkbox' } }

    stubHub({ card, access: [CLOSED, null] })
    await expect(agree({ Company: 'Me' })).rejects.toThrow('I agree')
    expect(asked).toEqual([])

    stubHub({ card, access: [CLOSED, null] })
    await agree({ Company: ' Me ', 'I agree': true, extra: 'no' })
    expect(asked[0]?.body).toEqual({ Company: 'Me', 'I agree': 'on' })
  })

  it('passes on why Hugging Face did not take the answers', async () => {
    stubHub({ access: [CLOSED], askStatus: 400 })
    await expect(agree()).rejects.toThrow('Bad answer')
  })

  it('leaves questions it does not know to the page', async () => {
    const card = { extra_gated_fields: { Company: 'text', Born: 'date_picker' } }

    stubHub({ card, access: [CLOSED] })
    expect(await readTerms(REPO)).toMatchObject({ isOnPage: true, fields: [] })
    await expect(agree({ Company: 'Me' })).rejects.toThrow('Open the page')
    expect(asked).toEqual([])
  })

  it('says to connect again when the sign-in may not ask', async () => {
    stubHub({ access: [CLOSED], askStatus: 403 })
    expect((await agree()).state).toBe('reconnect')

    signInScope = 'openid profile gated-repos'
    stubHub({ access: [CLOSED] })
    asked = []
    expect((await agree()).state).toBe('reconnect')
    expect(asked).toEqual([])

    signInScope = 'openid gated-repos request-gated-repos'
    stubHub({ access: [CLOSED], askStatus: 403 })
    await expect(agree()).rejects.toThrow('refused the request')
  })
})

describe('text of the author', () => {
  it('becomes plain text with https links', () => {
    expect(
      termsParts('See [License](https://a.co/l) and <a href="https://b.co/p">Policy</a>.'),
    ).toEqual([
      { text: 'See ', url: null },
      { text: 'License', url: 'https://a.co/l' },
      { text: ' and ', url: null },
      { text: 'Policy', url: 'https://b.co/p' },
      { text: '.', url: null },
    ])

    expect(termsParts('<script>x</script>[y](javascript:z)')).toEqual([
      { text: 'x[y](javascript:z)', url: null },
    ])
  })

  it('opens only sites the desktop app allows', () => {
    const files = ['src-tauri/capabilities/default.json', 'src-tauri/capability-remote.json']

    for (const file of files) {
      const text = readFileSync(file, 'utf8')

      for (const host of TERMS_HOSTS) {
        expect(text).toContain(`"https://${host}/*"`)
      }
    }

    expect(canOpenTermsUrl('https://bfl.ai/legal')).toBe(true)
    expect(canOpenTermsUrl('https://bfl.ai.evil.example/legal')).toBe(false)
  })

  it('keeps every paragraph, and takes a choice only from the list', () => {
    const terms = termsOfCard({
      extra_gated_prompt: 'One\n\nTwo',
      extra_gated_description: 'Three',
      extra_gated_fields: { Use: { type: 'select', options: ['A', { label: 'B', value: 'b' }] } },
    })

    const [field] = terms.fields

    expect(terms.text).toEqual(['One', 'Two', 'Three'])
    expect(field && answerOf(field, { Use: 'b' })).toBe('b')
    expect(field && answerOf(field, { Use: 'c' })).toBeNull()
  })
})
