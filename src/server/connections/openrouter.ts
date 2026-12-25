import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { OpenRouterConnectBody, OpenRouterConnectStatus } from '@/core/api/connections'
import { messageOf } from '@/core/errors'
import { SECRET_SCHEMAS } from '@/core/secret-names'

import { clearModelCatalog } from '../catalog/model-catalog'
import { HttpError } from '../errors'
import { globalState } from '../global-state'
import { setSecrets } from '../secrets'
import {
  cancelAttempt,
  emptySlot,
  SIGN_IN_ENDED,
  type SignInSlot,
  type SignInVisit,
  startAttempt,
} from '../sign-in/attempt'
import { assertCanSave } from './can-save'

const AUTHORIZE_URL = 'https://openrouter.ai/auth'
const KEY_URL = 'https://openrouter.ai/api/v1/auth/keys'
const TIMEOUT_MS = 20_000

const KeyReplySchema = z.object({ key: SECRET_SCHEMAS.OPENROUTER_API_KEY })

interface ConnectState {
  slot: SignInSlot
  error: string | null
  isConnected: boolean
}

const connect = globalState<ConnectState>('openRouterConnect', () => {
  return { slot: emptySlot(), error: null, isConnected: false }
})

export function openRouterStatus(): OpenRouterConnectStatus {
  const { slot, error, isConnected } = connect

  return { isWaiting: !isNil(slot.open), error, isConnected }
}

/** Opens the way back and returns the address for the user's browser. */
export async function connectOpenRouter(body: OpenRouterConnectBody): Promise<string> {
  const { limit, lifetime } = body

  assertCanSave(['OPENROUTER_API_KEY'])
  connect.error = null
  connect.isConnected = false

  const attempt = await startAttempt(connect.slot, finish)

  const query = new URLSearchParams({
    callback_url: attempt.redirectUri,
    code_challenge: attempt.challenge,
    code_challenge_method: 'S256',
    state: attempt.state,
    key_label: 'Unplatform AI',
    expiration: lifetime,
  })

  if (!isNil(limit)) {
    query.set('limit', String(limit))
  }

  return `${AUTHORIZE_URL}?${query.toString()}`
}

/** Stops waiting for the browser. */
export function cancelOpenRouter(): void {
  cancelAttempt(connect.slot)
}

async function finish(visit: SignInVisit): Promise<string> {
  const code = visit.answer.get('code')

  if (isNil(code)) {
    return 'OpenRouter was not connected. You can close this tab.'
  }

  try {
    const key = await requestKey(code, visit.verifier)

    await setSecrets({ OPENROUTER_API_KEY: key }, visit.isCurrent)
    connect.isConnected = visit.isCurrent()
    clearModelCatalog()

    return 'OpenRouter is connected. You can close this tab.'
  } catch (error) {
    if (!visit.isCurrent()) {
      return SIGN_IN_ENDED
    }

    connect.error = messageOf(error, 'Could not connect OpenRouter')

    return 'OpenRouter was not connected. The app says why.'
  }
}

async function requestKey(code: string, verifier: string): Promise<string> {
  const response = await fetch(KEY_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }).catch(() => {
    throw new HttpError(502, 'Could not reach OpenRouter')
  })

  if (!response.ok) {
    throw new HttpError(502, `OpenRouter refused the sign-in, with status ${response.status}`)
  }

  const reply = KeyReplySchema.safeParse(
    await response.json().catch(() => {
      return null
    }),
  )

  if (!reply.success) {
    throw new HttpError(502, 'OpenRouter sent an answer the app does not understand')
  }

  return reply.data.key
}
