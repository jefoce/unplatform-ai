import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import {
  answerOf,
  type MlxTerms,
  type MlxTermsBody,
  termsOfCard,
  type TermsState,
} from '@/core/mlx/repo-terms'
import { ASK_ACCESS_SCOPE } from '@/core/model-sites'
import type { Dict } from '@/core/utility-types'

import { HttpError } from '../errors'
import { hasSiteAccess, hasSiteScope, siteToken } from '../model-sites/access'
import { fetchHubModel, HUB_ORIGIN, HUB_SITE } from './hub'
import { assertRemoteOk, remoteFetch } from './remote-fetch'

const TIMEOUT_MS = 20_000

/** Access opens a moment after the user agreed. */
const RECHECK_MS = 1000
const RECHECKS = 3

const PAGE_HINT = 'Open the page and agree there instead.'

/** What the author of a repo asks for, and where this user stands. */
export async function readTerms(repoId: string): Promise<MlxTerms> {
  const [model, state] = await Promise.all([
    fetchHubModel({ repoId, revision: 'main' }),
    termsState(repoId),
  ])

  if (isNil(model)) {
    throw new HttpError(404, 'The repo does not exist, or it is private.')
  }

  return {
    repoId,
    url: `${HUB_ORIGIN}/${repoId}`,
    state,
    ...termsOfCard(model.cardData ?? null),
  }
}

/** Sends the user's yes, and their answers, to Hugging Face. */
export async function acceptTerms(body: MlxTermsBody): Promise<MlxTerms> {
  const terms = await readTerms(body.repoId)

  if (terms.state !== 'open') {
    return terms
  }

  if (!(await askAccess(body.repoId, answersOf(terms, body)))) {
    return { ...terms, state: 'reconnect' }
  }

  return { ...terms, state: await settledState(body.repoId) }
}

/** Exactly the questions the page asks now, all of them answered. */
function answersOf(terms: MlxTerms, body: MlxTermsBody): Dict<string | true> {
  if (terms.isOnPage) {
    throw new HttpError(400, `The author asks for more than the app can send. ${PAGE_HINT}`)
  }

  const answers: Dict<string | true> = {}

  for (const field of terms.fields) {
    const answer = answerOf(field, body.answers)

    if (isNil(answer)) {
      throw new HttpError(400, `Answer the question of the author first: ${field.name}`)
    }

    answers[field.name] = answer
  }

  return answers
}

/**
 * https://huggingface.co/docs/hub/oauth, scope `request-gated-repos`.
 * False when the sign-in is from before the app asked for that permission.
 */
async function askAccess(repoId: string, answers: Dict<string | true>): Promise<boolean> {
  const token = await siteToken('huggingface')

  if (isNil(token)) {
    throw new HttpError(400, 'Connect Hugging Face first')
  }

  const response = await fetch(`${HUB_ORIGIN}/${repoId}/ask-access`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(answers),
    // The answer is a redirect to the page, which nobody needs here.
    redirect: 'manual',
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => {
    throw new HttpError(502, 'Could not reach Hugging Face')
  })

  await response.body?.cancel()

  if (response.status === 401 || response.status === 403) {
    if (hasSiteScope('huggingface', ASK_ACCESS_SCOPE) !== true) {
      return false
    }

    throw refusedRequest(response)
  }

  if (response.status === 400 || response.status === 422) {
    throw new HttpError(400, `Hugging Face did not take the answers. ${PAGE_HINT}`)
  }

  if (response.status >= 400) {
    assertRemoteOk(response, HUB_SITE)
  }

  return true
}

function refusedRequest(response: Response): HttpError {
  const reason = response.headers.get('x-error-message')?.slice(0, 200) ?? 'no reason given'

  return new HttpError(400, `Hugging Face refused the request: ${reason}. ${PAGE_HINT}`)
}

async function settledState(repoId: string): Promise<TermsState> {
  for (let check = 0; check < RECHECKS; check += 1) {
    const state = await termsState(repoId)

    if (state !== 'open') {
      return state
    }

    await new Promise((resolve) => {
      setTimeout(resolve, RECHECK_MS)
    })
  }

  return 'open'
}

async function termsState(repoId: string): Promise<TermsState> {
  const response = await remoteFetch({
    url: `${HUB_ORIGIN}/api/models/${repoId}/auth-check`,
    headers: {},
    signal: AbortSignal.timeout(TIMEOUT_MS),
    site: HUB_SITE,
  })

  await response.body?.cancel()

  if (response.ok) {
    return 'granted'
  }

  if (response.status === 401 && !hasSiteAccess('huggingface')) {
    return 'sign-in'
  }

  if (response.status === 401) {
    throw new HttpError(
      400,
      'Hugging Face does not accept your account or token. Connect again in Settings.',
    )
  }

  if (response.status !== 403) {
    assertRemoteOk(response, HUB_SITE)
  }

  const state = refusedState(response.headers.get('x-error-message') ?? '')

  if (state === 'open' && hasSiteScope('huggingface', ASK_ACCESS_SCOPE) === false) {
    return 'reconnect'
  }

  return state
}

/** Hugging Face tells a waiting request from a missing one only in words. */
function refusedState(message: string): TermsState {
  if (isEmpty(message)) {
    return 'open'
  }

  if (/await|pending/i.test(message)) {
    return 'pending'
  }

  if (/reject/i.test(message)) {
    return 'rejected'
  }

  return 'open'
}
