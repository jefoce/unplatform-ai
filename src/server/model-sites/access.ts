import 'server-only'

import { isNil } from 'lodash-es'

import {
  MODEL_SITE_SIGN_IN,
  type ModelSite,
  packSignIn,
  type StoredSignIn,
  type TokenReply,
  unpackSignIn,
} from '@/core/model-sites'
import type { SecretName } from '@/core/secret-names'

import { globalState } from '../global-state'
import { getSecret, setSecrets } from '../secrets'
import { withLock } from '../sync/lock'
import { requestToken, revokeToken, SignInEndedError } from './token-client'

/** Renewed this long before it ends, so no request starts with a dying token. */
const RENEW_EARLY_MS = 2 * 60_000

/** For a site that names no end. */
const DEFAULT_LIFE_SECONDS = 3600

interface LiveToken {
  token: string
  expiresAt: number
}

const TOKEN_NAMES = {
  huggingface: 'HUGGINGFACE_TOKEN',
  civitai: 'CIVITAI_TOKEN',
} satisfies Record<ModelSite, SecretName>

/**
 * True or false for a sign-in that says what it may do. Null when nobody knows: a pasted token,
 * or a sign-in from before this was kept.
 */
export function hasSiteScope(site: ModelSite, scope: string): boolean | null {
  const granted = storedSignIn(site)?.scope

  if (isNil(granted)) {
    return null
  }

  return granted.split(/[\s,]+/).includes(scope)
}

/** Short-lived tokens stay in memory only. */
const live = globalState('modelSiteTokens', () => {
  return new Map<ModelSite, LiveToken>()
})

export function storedSignIn(site: ModelSite): StoredSignIn | null {
  return unpackSignIn(getSecret(MODEL_SITE_SIGN_IN[site].secret))
}

export function hasSiteAccess(site: ModelSite): boolean {
  return !isNil(storedSignIn(site)) || !isNil(getSecret(TOKEN_NAMES[site]))
}

/** The connected account, or else a token the user pasted. Null for neither. */
export async function siteToken(site: ModelSite): Promise<string | null> {
  const pasted = getSecret(TOKEN_NAMES[site])

  if (isNil(storedSignIn(site))) {
    return pasted
  }

  // One at a time: a refresh token works once, and a second try would end the sign-in.
  return withLock(`model-site-${site}`, async () => {
    const known = liveToken(site)

    if (!isNil(known)) {
      return known
    }

    const signIn = storedSignIn(site)

    if (isNil(signIn?.refreshToken)) {
      await forgetSignIn(site)

      return pasted
    }

    return renew(site, { ...signIn, refreshToken: signIn.refreshToken }).catch(
      async (error: unknown) => {
        if (error instanceof SignInEndedError) {
          await forgetSignIn(site)
        }

        throw error
      },
    )
  })
}

/** A sign-in without a refresh token is stored with the token itself. */
function liveToken(site: ModelSite): string | null {
  const { accessToken = null, expiresAt = null } = storedSignIn(site) ?? {}
  let token = live.get(site) ?? null

  if (isNil(token) && !isNil(accessToken)) {
    token = { token: accessToken, expiresAt: expiresAt ?? 0 }
  }

  if (isNil(token) || token.expiresAt - RENEW_EARLY_MS <= Date.now()) {
    return null
  }

  return token.token
}

interface RenewableSignIn extends StoredSignIn {
  refreshToken: string
}

async function renew(site: ModelSite, signIn: RenewableSignIn): Promise<string> {
  const reply = await requestToken(site, {
    grant_type: 'refresh_token',
    refresh_token: signIn.refreshToken,
  })

  // A site may keep the refresh token instead of sending a new one.
  await keepSignIn({
    site,
    user: signIn.user,
    reply,
    previous: signIn.refreshToken,
    scope: signIn.scope,
  })

  return reply.access_token
}

interface KeepSignInParams {
  site: ModelSite
  user: string | null
  reply: TokenReply
  previous: string | null

  /** Known from before, for a site that does not repeat it. */
  scope?: string | null

  /** Asked right before the save. False when the user cancelled meanwhile. */
  isWanted?: () => boolean
}

/** Keeps the account of a new sign-in. Waits for a running renewal, which would save the old one again. */
export async function keepNewSignIn(params: KeepSignInParams): Promise<void> {
  await withLock(`model-site-${params.site}`, () => {
    return keepSignIn(params)
  })
}

/** What outlives the app. The token itself is part of it only when nothing can renew it. */
function storedOf(params: KeepSignInParams, token: LiveToken): StoredSignIn {
  const { user, reply, previous } = params
  const refreshToken = reply.refresh_token ?? previous
  const scope = reply.scope ?? params.scope ?? null

  if (isNil(refreshToken)) {
    return { user, refreshToken, accessToken: token.token, expiresAt: token.expiresAt, scope }
  }

  return { user, refreshToken, accessToken: null, expiresAt: null, scope }
}

/** Saves the sign-in, and keeps the short-lived token in memory. Runs inside the lock. */
async function keepSignIn(params: KeepSignInParams): Promise<void> {
  const { site, reply, previous, isWanted } = params
  const expiresAt = Date.now() + (reply.expires_in ?? DEFAULT_LIFE_SECONDS) * 1000
  const token: LiveToken = { token: reply.access_token, expiresAt }
  const signIn = storedOf(params, token)

  // A renewal is for the same account, and its token works even when the save fails.
  if (!isNil(previous)) {
    live.set(site, token)
  }

  const isSame = signIn.refreshToken === previous && signIn.scope === (params.scope ?? null)

  if (!isSame || isNil(signIn.refreshToken)) {
    await setSecrets({ [MODEL_SITE_SIGN_IN[site].secret]: packSignIn(signIn) }, isWanted)
  }

  // Another account counts only once it is saved.
  live.set(site, token)
}

async function forgetSignIn(site: ModelSite): Promise<void> {
  live.delete(site)
  await setSecrets({ [MODEL_SITE_SIGN_IN[site].secret]: null })
}

/** Forgets the account here, and tells the site when it lets an app without a secret do that. */
export async function disconnectSite(site: ModelSite): Promise<void> {
  const signIn = storedSignIn(site)

  await withLock(`model-site-${site}`, () => {
    return forgetSignIn(site)
  })

  const token = signIn?.refreshToken ?? signIn?.accessToken

  if (!isNil(token)) {
    await revokeToken(site, token)
  }
}
