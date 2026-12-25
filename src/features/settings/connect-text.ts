import { isEmpty, isNil } from 'lodash-es'

import { formatBalance } from '@/core/pricing/format'
import type { CreditsInfo, SecretKeyStatus } from '@/core/types'

export const WAITING_LINE = 'Waiting for you to approve it in the browser'

const DAY_MS = 24 * 60 * 60_000

/** Offer a new key this early, so nothing stops in the middle of work. */
const RENEW_DAYS = 3

function daysLeft(credits: CreditsInfo | undefined, now: number): number | null {
  const end = Date.parse(credits?.keyExpiresAt ?? '')

  if (Number.isNaN(end)) {
    return null
  }

  return Math.max(0, Math.ceil((end - now) / DAY_MS))
}

function endText(days: number): string {
  if (days === 0) {
    return 'has ended'
  }

  if (days === 1) {
    return 'ends in 1 day'
  }

  return `ends in ${days} days`
}

interface KeyStateParams {
  status: SecretKeyStatus
  credits: CreditsInfo | undefined
  now: number
}

/** What Settings says about the saved OpenRouter key. */
export function keyLine(params: KeyStateParams): string {
  const { status, credits, now } = params

  if (status.source === 'env') {
    return 'Set by environment'
  }

  if (!status.set) {
    return 'Sign in and approve a key for this app. Nothing to copy.'
  }

  const parts = ['Connected']
  const days = daysLeft(credits, now)

  if (!isNil(credits?.keyLimitRemaining)) {
    parts.push(`${formatBalance(credits.keyLimitRemaining)} left on this key`)
  }

  if (!isNil(days)) {
    parts.push(endText(days))
  }

  return parts.join(', ')
}

interface KeyActions {
  canConnect: boolean
  canDisconnect: boolean
}

/** Which buttons a saved or missing key gets. */
export function keyActions(params: KeyStateParams, isWaiting: boolean): KeyActions {
  const { status } = params
  const canChange = !isWaiting && status.source !== 'env'

  return {
    canConnect: canChange && (!status.set || shouldRenewKey(params)),
    canDisconnect: canChange && status.set,
  }
}

/** True when the saved key ends soon, or OpenRouter answers and does not take it. */
function shouldRenewKey(params: KeyStateParams): boolean {
  const { credits, now } = params

  if (isNil(credits)) {
    return false
  }

  const days = daysLeft(credits, now)
  const isRefused = credits.isReachable && !isEmpty(credits.error)

  return isRefused || (!isNil(days) && days <= RENEW_DAYS)
}
