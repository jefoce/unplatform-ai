import 'server-only'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'

import { HttpError } from '../errors'
import { globalState } from '../global-state'
import { withLock } from '../sync/lock'

/**
 * A key older than this no longer blocks a retry.
 */
const IDEMPOTENCY_WINDOW_MS = 10 * 60 * 1000

interface SeenEntry {
  at: number
  value: unknown
}

const seen = globalState('idempotencyKeys', () => {
  return new Map<string, SeenEntry>()
})

const MAX_KEY_LENGTH = 128

/**
 * Header value one client sends per Generate, null when absent.
 */
export function idempotencyKeyOf(request: Request): string | null {
  const raw = request.headers.get('idempotency-key')

  if (!isNonEmptyString(raw)) {
    return null
  }

  return raw.slice(0, MAX_KEY_LENGTH)
}

function pruneSeen(now: number): void {
  for (const [key, entry] of seen) {
    if (now - entry.at >= IDEMPOTENCY_WINDOW_MS) {
      seen.delete(key)
    }
  }
}

interface WithIdempotencyParams<T> {
  key: string | null
  isReplay?: boolean
  run: () => Promise<T>
}

/**
 * Runs one create per key, so a repeated Generate never bills twice.
 * A failed run keeps the key free, so the user can retry after an error.
 */
export async function withIdempotency<T>(params: WithIdempotencyParams<T>): Promise<T> {
  const { key, isReplay, run } = params

  if (isNil(key)) {
    return run()
  }

  return withLock(`idempotency:${key}`, async () => {
    const now = Date.now()

    pruneSeen(now)

    const existing = seen.get(key)

    if (!isNil(existing)) {
      if (isReplay === true) {
        return existing.value as T
      }

      throw new HttpError(409, 'This Generate was already submitted')
    }

    const result = await run()

    seen.set(key, { at: Date.now(), value: result })

    return result
  })
}
