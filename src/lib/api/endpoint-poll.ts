import { scaled } from '@/core/time-scale'

/**
 * First health poll delay while a custom endpoint stays offline.
 * Lives beside the timer because `core/constants.ts` is at its line cap.
 */
export const ENDPOINT_POLL_BASE_MS = 15_000

/**
 * Longest health poll delay while an endpoint stays offline.
 */
export const ENDPOINT_POLL_MAX_MS = 300_000

/**
 * Share of each poll delay that jitter may add or drop.
 */
const ENDPOINT_POLL_JITTER = 0.2

export interface EndpointPoll {
  intervalMs: () => number
  noteResult: (isHealthy: boolean) => void
  reset: () => void
  resetVersion: () => number
  subscribe: (listener: () => void) => () => void
}

/**
 * Delay after `downCount` offline polls: 15, 30, 60, capped at 5 min.
 * Each step carries jitter so several tabs do not probe in lockstep.
 */
export function endpointPollDelay(downCount: number, random: () => number = Math.random): number {
  const step = Math.max(0, downCount - 1)
  const base = Math.min(ENDPOINT_POLL_BASE_MS * 2 ** step, ENDPOINT_POLL_MAX_MS)
  const swing = base * ENDPOINT_POLL_JITTER * (random() * 2 - 1)

  return Math.round(scaled(Math.min(ENDPOINT_POLL_MAX_MS, base + swing)))
}

/**
 * Backoff for the endpoint health poll.
 * A healthy result, focus or a user action resets it to the base interval.
 */
export function createEndpointPoll(random: () => number = Math.random): EndpointPoll {
  let downCount = 0
  let resetCount = 0
  const listeners = new Set<() => void>()

  return {
    intervalMs: () => {
      if (downCount === 0) {
        return scaled(ENDPOINT_POLL_BASE_MS)
      }

      return endpointPollDelay(downCount, random)
    },
    noteResult: (isHealthy) => {
      if (isHealthy) {
        downCount = 0

        return
      }

      downCount += 1
    },
    reset: () => {
      if (downCount === 0) {
        return
      }

      downCount = 0
      resetCount += 1

      for (const listener of listeners) {
        listener()
      }
    },
    resetVersion: () => {
      return resetCount
    },
    subscribe: (listener) => {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
  }
}
