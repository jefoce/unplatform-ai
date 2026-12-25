import 'server-only'

import { createHash, randomBytes } from 'node:crypto'

import { isNil } from 'lodash-es'

import { HttpError } from '../errors'
import { startCallbackServer } from './callback-server'

/** The codes of the sites live this long, and so does the open port. */
const WAIT_MS = 10 * 60_000

export const SIGN_IN_ENDED = 'This sign-in is no longer active. Start again in the app.'

/** The visit the site sent the browser back with. */
export interface SignInVisit {
  answer: URLSearchParams
  verifier: string
  redirectUri: string

  /** False once the user pressed Cancel or started again. Then nothing may be saved or reported. */
  isCurrent: () => boolean
}

export interface SignInAttempt {
  state: string
  challenge: string
  redirectUri: string
}

interface OpenAttempt {
  close: () => void
}

/** Holds the one sign-in of a kind that may still end with a saved key. */
export interface SignInSlot {
  open: OpenAttempt | null

  /** Goes up with every start and cancel. An older attempt no longer owns the slot. */
  turn: number
}

export function emptySlot(): SignInSlot {
  return { turn: 0, open: null }
}

/** Ends the attempt that waits for the browser, and any that is still starting. */
export function cancelAttempt(slot: SignInSlot): void {
  slot.turn += 1
  slot.open?.close()
  slot.open = null
}

/** Returns the text for the page the browser ends on. */
type FinishSignIn = (visit: SignInVisit) => Promise<string>

/** Opens the way back for one sign-in with PKCE. It replaces every earlier one of the slot. */
export async function startAttempt(slot: SignInSlot, finish: FinishSignIn): Promise<SignInAttempt> {
  cancelAttempt(slot)

  const { turn } = slot
  const verifier = randomBytes(48).toString('base64url')
  const state = randomBytes(24).toString('base64url')
  let isUsed = false

  const isCurrent = (): boolean => {
    return slot.turn === turn
  }

  const server = await startCallbackServer(async (answer) => {
    if (isNil(answer.get('state')) && isNil(answer.get('code'))) {
      return 'Nothing was connected. You can close this tab.'
    }

    if (isUsed || !isCurrent() || answer.get('state') !== state) {
      return SIGN_IN_ENDED
    }

    isUsed = true

    try {
      return await finish({ answer, verifier, redirectUri: server.redirectUri, isCurrent })
    } finally {
      if (isCurrent()) {
        cancelAttempt(slot)
      }
    }
  })

  // Another start or a cancel came while the port was opening.
  if (!isCurrent()) {
    server.close()

    throw new HttpError(409, 'This sign-in was replaced by a newer one.')
  }

  const timer = setTimeout(() => {
    cancelAttempt(slot)
  }, WAIT_MS)

  timer.unref()

  slot.open = {
    close: () => {
      clearTimeout(timer)
      server.close()
    },
  }

  return {
    state,
    challenge: createHash('sha256').update(verifier).digest('base64url'),
    redirectUri: server.redirectUri,
  }
}
