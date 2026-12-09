import { POLL_IDLE_AFTER_MS, POLL_IDLE_MS } from '@/core/constants'

interface PollIntervalParams {
  activeMs: number
  idleForMs: number
}

interface ShouldPollParams extends PollIntervalParams {
  now: number
  lastRunAt: number
  isHidden: boolean
}

/**
 * Interval for a background poll.
 * An idle app polls slower, never faster than its active interval.
 */
export function pollIntervalMs(params: PollIntervalParams): number {
  const { activeMs, idleForMs } = params

  if (idleForMs >= POLL_IDLE_AFTER_MS) {
    return Math.max(activeMs, POLL_IDLE_MS)
  }

  return activeMs
}

/**
 * True when a background poll may run now.
 * A hidden window never polls.
 */
export function shouldPoll(params: ShouldPollParams): boolean {
  const { now, lastRunAt, isHidden, activeMs, idleForMs } = params

  if (isHidden) {
    return false
  }

  return now - lastRunAt >= pollIntervalMs({ activeMs, idleForMs })
}
