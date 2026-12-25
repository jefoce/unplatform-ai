import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { SecretName } from './secret-names'

export const MODEL_SITES = ['huggingface', 'civitai'] as const

export type ModelSite = (typeof MODEL_SITES)[number]

export interface ModelSiteSignIn {
  name: string

  /**
   * Public id of this app on the site, from its OAuth settings. It is no secret and ships in the
   * build. Null until the app is registered there.
   */
  clientId: string | null
  authorizeUrl: string
  tokenUrl: string
  userUrl: string

  /** Null when the site ends a sign-in only for apps with a secret. */
  revokeUrl: string | null
  scope: string
  secret: SecretName
}

/**
 * Ports for the way back from the browser. Civitai compares the whole address, port included,
 * so every one has to be registered there. Hugging Face ignores the port.
 */
export const SIGN_IN_PORTS = [47811, 47812, 47813] as const

export const SIGN_IN_PATH = '/callback'

/** Lets the app ask an author for access after the user agreed to the terms. */
export const ASK_ACCESS_SCOPE = 'request-gated-repos'

export const MODEL_SITE_SIGN_IN: Readonly<Record<ModelSite, ModelSiteSignIn>> = {
  // https://huggingface.co/docs/hub/oauth
  huggingface: {
    name: 'Hugging Face',
    clientId: 'ebaa3676-32ec-4f48-bf4a-e72530f0dd90',
    authorizeUrl: 'https://huggingface.co/oauth/authorize',
    tokenUrl: 'https://huggingface.co/oauth/token',
    userUrl: 'https://huggingface.co/oauth/userinfo',
    revokeUrl: 'https://huggingface.co/oauth/revoke',
    // Name, models behind terms, and asking for access to them. No private repos.
    scope: `openid profile gated-repos ${ASK_ACCESS_SCOPE}`,
    secret: 'HUGGINGFACE_SIGN_IN',
  },
  // https://developer.civitai.com/site/oauth/endpoints
  civitai: {
    name: 'Civitai',
    clientId: '1854abad-55aa-47b4-8f77-48f300a37260',
    authorizeUrl: 'https://auth.civitai.com/api/auth/oauth/authorize',
    tokenUrl: 'https://auth.civitai.com/api/auth/oauth/token',
    userUrl: 'https://auth.civitai.com/api/auth/oauth/userinfo',
    revokeUrl: null,
    // UserRead, which is always granted, and ModelsRead: "Browse & download models".
    scope: '5',
    secret: 'CIVITAI_SIGN_IN',
  },
}

/** What stays in the keychain. The refresh token when there is one, else the token itself. */
const StoredSignInSchema = z.object({
  user: z.string().nullable(),
  refreshToken: z.string().nullable(),
  accessToken: z.string().nullable(),

  /** Milliseconds since 1970, for `accessToken`. */
  expiresAt: z.number().nullable(),

  /** Permissions the user gave. Null for a sign-in from before this was kept. */
  scope: z.string().nullable().default(null),
})

export type StoredSignIn = z.infer<typeof StoredSignInSchema>

/** One word, because keys may not hold spaces. */
export function packSignIn(signIn: StoredSignIn): string {
  return encodeURIComponent(JSON.stringify(signIn))
}

export function unpackSignIn(value: string | null): StoredSignIn | null {
  if (isNil(value)) {
    return null
  }

  try {
    return StoredSignInSchema.parse(JSON.parse(decodeURIComponent(value)))
  } catch {
    return null
  }
}

export const TokenReplySchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).nullish(),
  expires_in: z.number().positive().nullish(),
  scope: z.string().nullish(),
})

export type TokenReply = z.infer<typeof TokenReplySchema>

export const SiteUserSchema = z.object({ preferred_username: z.string().nullish() })

export interface ModelSiteStatus {
  site: ModelSite
  isConnected: boolean
  user: string | null

  /** The browser is open and the app waits for the answer. */
  isWaiting: boolean
  error: string | null
}

export interface ModelSitesResponse {
  sites: ModelSiteStatus[]
}

export interface ModelSiteConnectResponse {
  url: string
}
