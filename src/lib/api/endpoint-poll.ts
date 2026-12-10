import { ENDPOINT_POLL_BASE_MS, ENDPOINT_POLL_JITTER, ENDPOINT_POLL_MAX_MS } from '@/core/constants'

export interface EndpointPoll {
  intervalMs: () => number
  noteResult: (isHealthy: boolean) => void
  reset: () => void
}

/**
 * Delay after `downCount` offline polls: 15, 30, 60, capped at 5 min.
 * Each step carries jitter so several tabs do not probe in lockstep.
 */
export function endpointPollDelay(downCount: number, random: () => number = Math.random): number {
  const step = Math.max(0, downCount - 1)
  const base = Math.min(ENDPOINT_POLL_BASE_MS * 2 ** step, ENDPOINT_POLL_MAX_MS)
  const swing = base * ENDPOINT_POLL_JITTER * (random() * 2 - 1)

  return Math.round(base + swing)
}

/**
 * Backoff for the endpoint health poll.
 * A healthy result, focus or a user action resets it to the base interval.
 */
export function createEndpointPoll(random: () => number = Math.random): EndpointPoll {
  let downCount = 0

  return {
    intervalMs: () => {
      if (downCount === 0) {
        return ENDPOINT_POLL_BASE_MS
      }

      return endpointPollDelay(downCount, random)
    },
    noteResult: (isHealthy) => {
      downCount = isHealthy ? 0 : downCount + 1
    },
    reset: () => {
      downCount = 0
    },
  }
}
