import 'server-only'

import { createHash, randomBytes } from 'node:crypto'

import { isNil } from 'lodash-es'

import { startCallbackServer } from './callback-server'

/** The codes of the sites live this long, and so does the open port. */
const WAIT_MS = 10 * 60_000

/** The visit the site sent the browser back with. */
export interface SignInVisit {
  answer: URLSearchParams
  verifier: string
  redirectUri: string

  /** False once the user pressed Cancel or started again, so nothing may be saved. */
  isCurrent: () => boolean
}

export interface SignInAttempt {
  state: string
  challenge: string
  redirectUri: string
  close: () => void
}

/** Returns the text for the page the browser ends on. */
type FinishSignIn = (visit: SignInVisit) => Promise<string>

interface StartAttemptParams {
  finish: FinishSignIn

  /** Runs once, after the visit, a cancel or the time limit. */
  onEnd: () => void
}

/** Opens the way back for one sign-in with PKCE. Only the browser that was sent there may finish it. */
export async function startAttempt(params: StartAttemptParams): Promise<SignInAttempt> {
  const verifier = randomBytes(48).toString('base64url')
  const state = randomBytes(24).toString('base64url')
  let isUsed = false
  let isOpen = true

  const server = await startCallbackServer(async (answer) => {
    if (isNil(answer.get('state')) && isNil(answer.get('code'))) {
      return 'Nothing was connected. You can close this tab.'
    }

    if (isUsed || !isOpen || answer.get('state') !== state) {
      return 'This sign-in is no longer active. Start again in the app.'
    }

    isUsed = true

    try {
      return await params.finish({
        answer,
        verifier,
        redirectUri: server.redirectUri,
        isCurrent: () => {
          return isOpen
        },
      })
    } finally {
      close()
    }
  })

  const timer = setTimeout(close, WAIT_MS)

  timer.unref()

  function close(): void {
    if (!isOpen) {
      return
    }

    isOpen = false
    clearTimeout(timer)
    server.close()
    params.onEnd()
  }

  return {
    state,
    challenge: createHash('sha256').update(verifier).digest('base64url'),
    redirectUri: server.redirectUri,
    close,
  }
}
