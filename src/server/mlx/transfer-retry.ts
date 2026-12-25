import 'server-only'

import { setTimeout as sleep } from 'node:timers/promises'

import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import { isRecord } from '@/core/guards'

import { HttpError } from '../errors'
import { ModelError } from '../models/errors'

/** Tries in a row that bring no new bytes. Any progress starts the count again. */
const IDLE_TRIES_MAX = 6
const FIRST_WAIT_MS = 1000
const LONGEST_WAIT_MS = 30_000

/** The site said no, so asking again would not help. */
export class RefusedDownloadError extends Error {}

interface RetryParams {
  signal: AbortSignal
  bytesDone: () => Promise<number>

  /** One try. It goes on where the last one stopped. */
  attempt: () => Promise<void>
}

function isDiskFull(error: unknown): boolean {
  return isRecord(error) && error.code === 'ENOSPC'
}

/** Such as a sign-in that ended. The text says what to do. */
function isRefusal(error: unknown): boolean {
  if (error instanceof ModelError && error.kind === 'checksum') {
    return true
  }

  return error instanceof RefusedDownloadError || (error instanceof HttpError && error.status < 500)
}

/** Goes on after a lost connection. A download of 50 GB sees more than one. */
export async function withRetries(params: RetryParams): Promise<void> {
  const { attempt, bytesDone, signal } = params
  let idleTries = 0
  let before = await bytesDone()

  for (;;) {
    const failure = await attempt().then(
      () => {
        return null
      },
      (error: unknown) => {
        return { error }
      },
    )

    if (isNil(failure)) {
      return
    }

    const { error } = failure

    signal.throwIfAborted()

    if (isRefusal(error)) {
      throw error
    }

    if (isDiskFull(error)) {
      throw new Error('The disk is full. Free some space, then resume.')
    }

    const now = await bytesDone()

    idleTries += 1

    if (now > before) {
      idleTries = 0
    }

    before = now

    if (idleTries >= IDLE_TRIES_MAX) {
      console.error('[mlx] download gave up', messageOf(error, 'unknown'))

      throw new Error('The connection was lost. Resume to go on from here.')
    }

    await sleep(Math.min(FIRST_WAIT_MS * 2 ** idleTries, LONGEST_WAIT_MS), undefined, { signal })
  }
}
