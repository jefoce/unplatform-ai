import 'server-only'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import type { CloudflareAccount } from '@/core/api/connections'

import { HttpError } from '../errors'

const API_URL = 'https://api.cloudflare.com/client/v4'
const TIMEOUT_MS = 20_000
const ACCOUNTS_PER_PAGE = 50
const ACCOUNT_PAGES_MAX = 20
const DAY_SECONDS = 24 * 60 * 60

/** Same as the rule in the setup guide. The app sends files again after 25 days. */
const REFS_DAYS = 30

/** Cloudflare's own default rule. Setting any rule drops it, so it is sent along. */
const UNFINISHED_DAYS = 7

const ApiErrorSchema = z.object({ code: z.number(), message: z.string() })

type ApiError = z.infer<typeof ApiErrorSchema>

/** "Please enable R2 through the Cloudflare Dashboard." */
const R2_TURNED_OFF_CODE = 10_042

const ReplySchema = z.object({
  success: z.boolean(),
  errors: z.array(ApiErrorSchema).default([]),
  result: z.unknown(),
})

const TokenSchema = z.object({ id: z.string().min(1), status: z.string() })

const AccountSchema = z.object({ id: z.string(), name: z.string() })

const AccountsSchema = z.array(AccountSchema)

/** R2 needs a card on file and one click before the first bucket. */
export class R2TurnedOffError extends Error {}

interface CallParams {
  token: string
  path: string
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
}

async function call(params: CallParams): Promise<unknown> {
  const { token, path, method = 'GET', body } = params

  const init: RequestInit = {
    method,
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  }

  if (!isNil(body)) {
    init.body = JSON.stringify(body)
  }

  const response = await fetch(`${API_URL}${path}`, init).catch(() => {
    throw new HttpError(502, 'Could not reach Cloudflare')
  })

  const reply = ReplySchema.safeParse(
    await response.json().catch(() => {
      return null
    }),
  )

  if (reply.success && reply.data.success) {
    return reply.data.result
  }

  throw refusal(response.status, reply.data?.errors ?? [])
}

function refusal(status: number, errors: readonly ApiError[]): Error {
  const isTurnedOff = errors.some((error) => {
    return error.code === R2_TURNED_OFF_CODE || /enable r2/i.test(error.message)
  })

  if (isTurnedOff) {
    return new R2TurnedOffError()
  }

  if (status === 401 || status === 403) {
    return new HttpError(400, 'Cloudflare refused this token. Create a new one and paste it here.')
  }

  return new HttpError(502, `Cloudflare answered with status ${status}`)
}

/** The id of a working token. It is also the S3 access key. */
export async function readTokenId(token: string): Promise<string> {
  const found = TokenSchema.safeParse(await call({ token, path: '/user/tokens/verify' }))

  if (!found.success || found.data.status !== 'active') {
    throw new HttpError(400, 'This token is not active. Create a new one and paste it here.')
  }

  return found.data.id
}

export async function listAccounts(token: string): Promise<CloudflareAccount[]> {
  const accounts: CloudflareAccount[] = []

  for (let page = 1; page <= ACCOUNT_PAGES_MAX; page += 1) {
    const path = `/accounts?per_page=${ACCOUNTS_PER_PAGE}&page=${page}`
    const found = AccountsSchema.safeParse(await call({ token, path }))

    if (!found.success) {
      throw new HttpError(502, 'Cloudflare sent an answer the app does not understand')
    }

    accounts.push(...found.data)

    if (found.data.length < ACCOUNTS_PER_PAGE) {
      break
    }
  }

  return accounts
}

export interface BucketParams {
  token: string
  accountId: string
  bucket: string
}

export async function createBucket(params: BucketParams): Promise<void> {
  const { token, accountId, bucket } = params

  await call({
    token,
    method: 'POST',
    path: `/accounts/${accountId}/r2/buckets`,
    body: { name: bucket },
  })
}

/** Works only on an empty bucket. */
export async function deleteBucket(params: BucketParams): Promise<void> {
  const { token, accountId, bucket } = params

  await call({ token, method: 'DELETE', path: `/accounts/${accountId}/r2/buckets/${bucket}` })
}

function afterDays(days: number) {
  return { condition: { type: 'Age', maxAge: days * DAY_SECONDS } }
}

/** Replaces every rule of the bucket, so only for one the app just made. */
export async function setCleanupRules(params: BucketParams): Promise<void> {
  const { token, accountId, bucket } = params

  await call({
    token,
    method: 'PUT',
    path: `/accounts/${accountId}/r2/buckets/${bucket}/lifecycle`,
    body: {
      rules: [
        {
          id: 'refs',
          enabled: true,
          conditions: { prefix: 'refs/' },
          deleteObjectsTransition: afterDays(REFS_DAYS),
        },
        {
          id: 'unfinished-uploads',
          enabled: true,
          conditions: { prefix: '' },
          abortMultipartUploadsTransition: afterDays(UNFINISHED_DAYS),
        },
      ],
    },
  })
}
