import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import {
  MODEL_SITE_SIGN_IN,
  type ModelSite,
  SiteUserSchema,
  type TokenReply,
  TokenReplySchema,
} from '@/core/model-sites'
import type { Dict } from '@/core/utility-types'

import { HttpError } from '../errors'

const TIMEOUT_MS = 20_000

const ErrorSchema = z.object({ error: z.string() })

/** The site ended the sign-in, or the user did. Asking again with the same token never helps. */
export class SignInEndedError extends HttpError {
  constructor(name: string) {
    super(400, `${name} ended the sign-in. Connect again in Settings.`)
  }
}

/** Swaps a code or a refresh token for a new token. */
export async function requestToken(site: ModelSite, fields: Dict<string>): Promise<TokenReply> {
  const { name, tokenUrl, clientId } = MODEL_SITE_SIGN_IN[site]

  const response = await post(tokenUrl, { ...fields, client_id: clientId ?? '' }).catch(() => {
    throw new HttpError(502, `Could not reach ${name}`)
  })

  const body: unknown = await response.json().catch(() => {
    return null
  })

  if (!response.ok) {
    if (ErrorSchema.safeParse(body).data?.error === 'invalid_grant') {
      throw new SignInEndedError(name)
    }

    throw new HttpError(502, `${name} refused the sign-in, with status ${response.status}`)
  }

  const parsed = TokenReplySchema.safeParse(body)

  if (!parsed.success) {
    throw new HttpError(502, `${name} sent an answer the app does not understand`)
  }

  return parsed.data
}

/** Only for display, so a failure is no reason to stop. */
export async function readUserName(site: ModelSite, token: string): Promise<string | null> {
  try {
    const response = await fetch(MODEL_SITE_SIGN_IN[site].userUrl, {
      headers: { authorization: `Bearer ${token}` },
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })

    return SiteUserSchema.parse(await response.json()).preferred_username ?? null
  } catch {
    return null
  }
}

/** Best effort. The token is forgotten here either way. */
export async function revokeToken(site: ModelSite, token: string): Promise<void> {
  const { revokeUrl, clientId } = MODEL_SITE_SIGN_IN[site]

  if (isNil(revokeUrl)) {
    return
  }

  await post(revokeUrl, { token, client_id: clientId ?? '' }).catch(() => {})
}

function post(url: string, fields: Dict<string>): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    body: new URLSearchParams(fields),
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
}
