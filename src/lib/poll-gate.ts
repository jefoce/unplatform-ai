/**
 * Idle time after which a background poll backs off.
 */
export const POLL_IDLE_AFTER_MS = 120_000

/**
 * Slower interval for a background poll while the app stays idle.
 */
export const POLL_IDLE_MS = 300_000

interface PollIntervalParams {
  activeMs: number
  idleForMs: number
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
