import 'server-only'

import { createHash, randomBytes } from 'node:crypto'

import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import {
  MODEL_SITE_SIGN_IN,
  MODEL_SITES,
  type ModelSite,
  type ModelSitesResponse,
} from '@/core/model-sites'

import { HttpError } from '../errors'
import { globalState } from '../global-state'
import { secretStatus } from '../secrets'
import { FILE_STORAGE_REQUIRED_MESSAGE } from '../secrets/access'
import { disconnectSite, keepSignIn, storedSignIn } from './access'
import { startCallbackServer } from './callback-server'
import { readUserName, requestToken } from './token-client'

/** Civitai's codes live this long, and so does the open port. */
const WAIT_MS = 10 * 60_000

interface Attempt {
  site: ModelSite
  state: string
  verifier: string
  redirectUri: string
  isUsed: boolean
  close: () => void
}

interface ConnectState {
  attempt: Attempt | null
  errors: Map<ModelSite, string>
}

const connect = globalState<ConnectState>('modelSiteConnect', () => {
  return { attempt: null, errors: new Map() }
})

/** Opens the way back and returns the address for the user's browser. */
export async function connectSite(site: ModelSite): Promise<string> {
  const { name, clientId, authorizeUrl, scope } = MODEL_SITE_SIGN_IN[site]

  if (isNil(clientId)) {
    throw new HttpError(
      409,
      `Signing in to ${name} is not set up in this build yet. Use a token instead.`,
    )
  }

  // Else the sign-in would end with nowhere to keep it.
  if (secretStatus().requiresFileConsent) {
    throw new HttpError(409, FILE_STORAGE_REQUIRED_MESSAGE)
  }

  cancelConnect()
  connect.errors.delete(site)

  const verifier = randomBytes(48).toString('base64url')
  const state = randomBytes(24).toString('base64url')
  const server = await startCallbackServer(finish)
  const timer = setTimeout(cancelConnect, WAIT_MS)

  timer.unref()

  connect.attempt = {
    site,
    state,
    verifier,
    redirectUri: server.redirectUri,
    isUsed: false,
    close: () => {
      clearTimeout(timer)
      server.close()
    },
  }

  const url = new URL(authorizeUrl)

  url.search = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: server.redirectUri,
    scope,
    state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  }).toString()

  return url.href
}

export function cancelConnect(): void {
  connect.attempt?.close()
  connect.attempt = null
}

function refusalText(name: string, code: string): string {
  if (code === 'invalid_scope') {
    return `${name} refused the sign-in: this app is not registered there for a permission it asks for.`
  }

  return `${name} refused the sign-in (${code.replaceAll(/[^a-z_]/g, '').slice(0, 40)}).`
}

/** Handles the visit from the browser. Only the attempt that sent the user there may finish. */
async function finish(params: URLSearchParams): Promise<string> {
  const { attempt } = connect

  if (isNil(attempt) || attempt.isUsed || params.get('state') !== attempt.state) {
    return 'This sign-in is no longer active. Start again in the app.'
  }

  attempt.isUsed = true
  const { site, verifier, redirectUri } = attempt
  const { name } = MODEL_SITE_SIGN_IN[site]
  const code = params.get('code')

  try {
    const refusal = params.get('error')

    // The user's own no needs no explanation.
    if (!isNil(refusal) && refusal !== 'access_denied') {
      throw new Error(refusalText(name, refusal))
    }

    if (isNil(code)) {
      return `${name} was not connected. You can close this tab.`
    }

    const reply = await requestToken(site, {
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
    })

    const user = await readUserName(site, reply.access_token)

    await keepSignIn({ site, user, reply, previous: null })

    return `${name} is connected. You can close this tab.`
  } catch (error) {
    connect.errors.set(site, messageOf(error, `Could not connect ${name}`))

    return `${name} was not connected. The app says why.`
  } finally {
    if (connect.attempt === attempt) {
      cancelConnect()
    }
  }
}

export async function disconnect(site: ModelSite): Promise<void> {
  connect.errors.delete(site)
  await disconnectSite(site)
}

export function modelSitesStatus(): ModelSitesResponse {
  return {
    sites: MODEL_SITES.map((site) => {
      const signIn = storedSignIn(site)

      return {
        site,
        isConnected: !isNil(signIn),
        user: signIn?.user ?? null,
        isWaiting: connect.attempt?.site === site,
        error: connect.errors.get(site) ?? null,
      }
    }),
  }
}
