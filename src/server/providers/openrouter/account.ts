import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { FETCH_TIMEOUTS } from '@/core/constants'
import { messageOf } from '@/core/errors'
import { isNonEmptyString } from '@/core/guards'
import { OPENROUTER_UNREACHABLE_REASON } from '@/core/providers/openrouter'

import { getSecret, registerSecretsListener, secretsReadyForRead } from '../../secrets'
import { createTtlCache, type TtlLoadResult } from '../../sync/ttl-cache'
import type { AccountLookupParams, ProviderAccount } from '../types'
import { isFetchFailure } from './errors'

const BASE_URL = 'https://openrouter.ai'
const CACHE_MS = 30_000

// `/key` sends null for an unlimited key and omits fields it does not track.
const KeyDataSchema = z
  .object({
    limit: z.number().nullish(),
    limit_remaining: z.number().nullish(),
    expires_at: z.string().nullish(),
    usage_daily: z.number().nullish(),
    usage_monthly: z.number().nullish(),
  })
  .loose()

const KeySchema = z.object({ data: KeyDataSchema }).loose()

const CreditsDataSchema = z
  .object({
    total_credits: z.number(),
    total_usage: z.number(),
  })
  .loose()

const CreditsSchema = z.object({ data: CreditsDataSchema }).loose()

type KeyData = z.infer<typeof KeyDataSchema>

type CreditsData = z.infer<typeof CreditsDataSchema>

const cache = createTtlCache<ProviderAccount>({
  key: 'credits',
  okTtlMs: CACHE_MS,
  failTtlMs: 0,
})

/** Key and management credits, cached for 30 seconds. Failures are retried, never cached. */
export async function getProviderAccount(opts?: AccountLookupParams): Promise<ProviderAccount> {
  return cache.get('account', loadAccount, opts?.fresh === true)
}

async function loadAccount(
  previous: ProviderAccount | undefined,
): Promise<TtlLoadResult<ProviderAccount>> {
  try {
    const loaded = await loadCredits(previous)

    logAccount(loaded.account)

    return { value: loaded.account, isOk: loaded.isOk }
  } catch (error) {
    const isUnreachable = isFetchFailure(error)
    let message = messageOf(error, 'Credits request failed')

    if (isUnreachable) {
      message = OPENROUTER_UNREACHABLE_REASON
    }

    const account = withError({
      previous,
      message,
      isReachable: !isUnreachable,
      isKeyRefused: error instanceof KeyRefusedError,
    })

    logAccount(account)

    return { value: account, isOk: false }
  }
}

/** The key that was sent is not valid. Reaches `loadAccount` only from the API key. */
class KeyRefusedError extends Error {}

interface LoadedAccount {
  account: ProviderAccount
  isOk: boolean
}

async function loadCredits(previous: ProviderAccount | undefined): Promise<LoadedAccount> {
  await secretsReadyForRead()
  const fetchedAt = new Date().toISOString()
  const key = getSecret('OPENROUTER_API_KEY')

  if (!isNonEmptyString(key)) {
    throw new Error('OpenRouter key is not set. Open Settings.')
  }

  const info = accountOf(await fetchKey(key), fetchedAt)

  const managementKey = getSecret('OPENROUTER_MANAGEMENT_KEY')

  if (!isNonEmptyString(managementKey)) {
    return { account: info, isOk: true }
  }

  try {
    const credits = await fetchCredits(managementKey)

    return {
      account: {
        ...info,
        balance: credits.total_credits - credits.total_usage,
        source: 'management',
      },
      isOk: true,
    }
  } catch (error) {
    // Keep the last good balance, but do not cache the failure.
    return {
      account: {
        ...info,
        balance: previous?.balance ?? null,
        error: messageOf(error, 'Credits request failed'),
      },
      isOk: false,
    }
  }
}

function accountOf(key: KeyData, fetchedAt: string): ProviderAccount {
  return {
    balance: null,
    keyLimitRemaining: key.limit_remaining ?? null,
    keyLimit: key.limit ?? null,
    keyExpiresAt: key.expires_at ?? null,
    usageDaily: key.usage_daily ?? null,
    usageMonthly: key.usage_monthly ?? null,
    source: 'key',
    fetchedAt,
    isReachable: true,
    isKeyRefused: false,
    error: null,
  }
}

async function fetchKey(key: string): Promise<KeyData> {
  const parsed = KeySchema.safeParse(await getJson(`${BASE_URL}/api/v1/key`, key))

  if (!parsed.success) {
    throw new Error('Invalid OpenRouter key response')
  }

  return parsed.data.data
}

async function fetchCredits(key: string): Promise<CreditsData> {
  const parsed = CreditsSchema.safeParse(await getJson(`${BASE_URL}/api/v1/credits`, key))

  if (!parsed.success) {
    throw new Error('Invalid OpenRouter credits response')
  }

  return parsed.data.data
}

async function getJson(url: string, key: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${key}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(FETCH_TIMEOUTS.meta),
  })

  if (res.status === 401) {
    throw new KeyRefusedError(`OpenRouter 401 ${res.statusText}`)
  }

  if (!res.ok) {
    throw new Error(`OpenRouter ${res.status} ${res.statusText}`)
  }

  return res.json()
}

function logAccount(account: ProviderAccount): void {
  console.log(
    `[credits] account ${JSON.stringify({
      source: account.source,
      fetchedAt: account.fetchedAt,
    })}`,
  )
}

interface WithErrorParams {
  previous: ProviderAccount | undefined
  message: string
  isReachable: boolean
  isKeyRefused: boolean
}

function withError(params: WithErrorParams): ProviderAccount {
  const { previous: last, message, isReachable, isKeyRefused } = params

  if (!isNil(last)) {
    return { ...last, error: message, isReachable, isKeyRefused }
  }

  const fetchedAt = new Date().toISOString()

  return {
    balance: null,
    keyLimitRemaining: null,
    keyLimit: null,
    keyExpiresAt: null,
    usageDaily: null,
    usageMonthly: null,
    source: 'none',
    fetchedAt,
    isReachable,
    isKeyRefused,
    error: message,
  }
}

/** Clears the account cache when keys change. */
export function registerAccountSecretsListener(): void {
  registerSecretsListener('account', () => {
    cache.clear()
  })
}
