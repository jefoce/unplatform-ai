import { z } from 'zod'

/** What OpenRouter lets a link suggest. https://openrouter.ai/docs/guides/overview/auth/oauth */
export const KEY_LIFETIMES = ['7-days', '30-days', '90-days', '1-year', 'never'] as const

export type KeyLifetime = (typeof KEY_LIFETIMES)[number]

export const DEFAULT_KEY_LIFETIME: KeyLifetime = '30-days'

/** Suggested spend limit of a new key, in dollars. */
export const DEFAULT_KEY_LIMIT_USD = 10

export const MAX_KEY_LIMIT_USD = 100_000

/** `limit` is in whole dollars, null for a key without a limit. */
export const OpenRouterConnectBodySchema = z.object({
  limit: z.number().int().min(1).max(MAX_KEY_LIMIT_USD).nullable(),
  lifetime: z.enum(KEY_LIFETIMES),
})

export type OpenRouterConnectBody = z.infer<typeof OpenRouterConnectBodySchema>

export interface OpenRouterConnectResponse {
  url: string
}

export interface OpenRouterConnectStatus {
  error: string | null

  /** The browser is open and the app waits for the answer. */
  isWaiting: boolean

  /** The last sign-in ended with a saved key. Not true after a cancel, a failure or the time limit. */
  isConnected: boolean
}

export const R2ConnectBodySchema = z.object({
  token: z.string().trim().min(1).max(512),

  /** The account to use, when the token reaches more than one. */
  accountId: z
    .string()
    .regex(/^[a-f0-9]{32}$/)
    .nullable(),
})

export type R2ConnectBody = z.infer<typeof R2ConnectBodySchema>

export interface CloudflareAccount {
  id: string
  name: string
}

interface R2Connected {
  status: 'connected'
}

interface R2ChooseAccount {
  status: 'choose-account'
  accounts: CloudflareAccount[]
}

interface R2TurnedOff {
  status: 'turned-off'

  /** The page that turns R2 on for this account. */
  url: string
}

export type R2ConnectResult = R2Connected | R2ChooseAccount | R2TurnedOff

const TOKEN_PERMISSION = JSON.stringify([{ key: 'workers_r2', type: 'edit' }])

/**
 * Opens Cloudflare's own form with the permission filled in. A user token, because only that kind
 * can be checked without an account ID. The link can only suggest all accounts, since the app does
 * not know one yet, so Settings says how to pick one on the form.
 * https://developers.cloudflare.com/fundamentals/api/how-to/account-owned-token-template/
 */
export const R2_TOKEN_URL = `https://dash.cloudflare.com/profile/api-tokens?${new URLSearchParams({
  permissionGroupKeys: TOKEN_PERMISSION,
  accountId: '*',
  zoneId: 'all',
  name: 'Unplatform AI',
}).toString()}`
