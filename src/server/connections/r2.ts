import 'server-only'

import { createHash, randomBytes } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'

import { isEmpty, isNil } from 'lodash-es'

import type { CloudflareAccount, R2ConnectBody, R2ConnectResult } from '@/core/api/connections'
import { messageOf } from '@/core/errors'
import { R2_NAMES } from '@/core/secret-names'

import { clearModelCatalog } from '../catalog/model-catalog'
import { HttpError } from '../errors'
import { getSecret, setSecrets } from '../secrets'
import { r2StoreConfig } from '../storage/r2'
import { createS3Store } from '../storage/s3-store'
import { withLock } from '../sync/lock'
import { assertCanSave } from './can-save'
import {
  type BucketParams,
  createBucket,
  deleteBucket,
  listAccounts,
  R2TurnedOffError,
  readTokenId,
  setCleanupRules,
} from './cloudflare-api'

/** A new token can take some seconds to work for files. */
const PROBE_TRIES = 6
const PROBE_PAUSE_MS = 2500

/** Tokens that belong to an account instead of a person. They cannot be checked the same way. */
const ACCOUNT_TOKEN_PREFIX = 'cfat_'

/** Makes a bucket of its own for this computer and saves its keys. The token is not kept. */
export function connectR2(body: R2ConnectBody): Promise<R2ConnectResult> {
  // One at a time, so a double click never makes two buckets.
  return withLock('connect-r2', () => {
    return connect(body)
  })
}

async function connect(body: R2ConnectBody): Promise<R2ConnectResult> {
  const { token, accountId } = body

  assertCanSave(R2_NAMES)

  if (token.startsWith(ACCOUNT_TOKEN_PREFIX)) {
    throw new HttpError(
      400,
      'This is an account token. Open Cloudflare again and create a user token.',
    )
  }

  // The second of two requests, or a retry whose answer got lost.
  if (!hasNoKeys()) {
    return alreadyConnected(body)
  }

  const accessKeyId = await readTokenId(token)
  const accounts = await listAccounts(token)
  const account = accountOf(accounts, accountId)

  if (isNil(account)) {
    return { status: 'choose-account', accounts }
  }

  const bucket: BucketParams = {
    token,
    accountId: account.id,
    // Never one that exists: the app deletes files under refs/ that it does not know.
    bucket: `unplatform-ai-${randomBytes(3).toString('hex')}`,
  }

  try {
    await createBucket(bucket)
  } catch (error) {
    if (error instanceof R2TurnedOffError) {
      return { status: 'turned-off', url: `https://dash.cloudflare.com/${account.id}/r2/overview` }
    }

    throw error
  }

  try {
    await setCleanupRules(bucket)
    await saveKeys(bucket, accessKeyId)
  } catch (error) {
    await removeNewBucket(bucket, error)

    throw error
  }

  return { status: 'connected' }
}

function hasNoKeys(): boolean {
  return R2_NAMES.every((name) => {
    return isNil(getSecret(name))
  })
}

/** Only the same token for the same account gets the bucket it already made. */
function alreadyConnected(body: R2ConnectBody): R2ConnectResult {
  const { token, accountId } = body
  const isSameToken = getSecret('R2_SECRET_ACCESS_KEY') === secretKeyOf(token)

  if (isSameToken && (isNil(accountId) || accountId === getSecret('R2_ACCOUNT_ID'))) {
    return { status: 'connected' }
  }

  throw new HttpError(409, 'Cloudflare R2 is already connected. Disconnect it first.')
}

/** https://developers.cloudflare.com/r2/api/tokens/#get-s3-api-credentials-from-an-api-token */
function secretKeyOf(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

function accountOf(accounts: CloudflareAccount[], id: string | null): CloudflareAccount | null {
  if (isEmpty(accounts)) {
    throw new HttpError(400, 'This token reaches no account. Create a new one and paste it here.')
  }

  if (isNil(id) && accounts.length > 1) {
    return null
  }

  const found = accounts.find((account) => {
    return isNil(id) || account.id === id
  })

  if (isNil(found)) {
    throw new HttpError(400, 'This token does not reach that account.')
  }

  return found
}

/** A bucket the app cannot take back is named, so the user can delete it on Cloudflare. */
async function removeNewBucket(params: BucketParams, cause: unknown): Promise<void> {
  try {
    await deleteBucket(params)
  } catch {
    const reason = messageOf(cause, 'Could not connect Cloudflare')

    throw new HttpError(
      502,
      `${reason} The new bucket ${params.bucket} could not be removed. Delete it on Cloudflare.`,
    )
  }
}

/** Saves only keys that wrote, found and deleted a test file. */
async function saveKeys(params: BucketParams, accessKeyId: string): Promise<void> {
  const { token, accountId, bucket } = params

  const secretAccessKey = secretKeyOf(token)
  const store = createS3Store(r2StoreConfig({ accountId, bucket, accessKeyId, secretAccessKey }))

  for (let count = 1; ; count += 1) {
    const result = await store.testConnection()

    if (result.ok) {
      break
    }

    if (count === PROBE_TRIES) {
      throw new HttpError(502, 'The new bucket did not accept a test file. Try again in a minute.')
    }

    await sleep(PROBE_PAUSE_MS)
  }

  // Keys saved by hand while the bucket was made win.
  await setSecrets(
    {
      R2_ACCOUNT_ID: accountId,
      R2_ACCESS_KEY_ID: accessKeyId,
      R2_SECRET_ACCESS_KEY: secretAccessKey,
      R2_BUCKET: bucket,
    },
    hasNoKeys,
  )

  clearModelCatalog()
}
