import { afterEach, describe, expect, it, vi } from 'vitest'

import { ENDPOINT_POLL_BASE_MS, ENDPOINT_POLL_MAX_MS } from '@/core/constants'
import { createEndpointPoll, endpointPollDelay } from '@/lib/api/endpoint-poll'

afterEach(() => {
  vi.useRealTimers()
})

describe('endpoint poll backoff', () => {
  it('doubles the delay from 15 s up to the 5 min cap', () => {
    const random = () => 0.5

    expect(endpointPollDelay(1, random)).toBe(15_000)
    expect(endpointPollDelay(2, random)).toBe(30_000)
    expect(endpointPollDelay(3, random)).toBe(60_000)
    expect(endpointPollDelay(4, random)).toBe(120_000)
    expect(endpointPollDelay(5, random)).toBe(240_000)
    expect(endpointPollDelay(6, random)).toBe(300_000)
    expect(endpointPollDelay(20, random)).toBe(300_000)
  })

  it('keeps the jitter within a fifth of the step', () => {
    expect(endpointPollDelay(3, () => 0)).toBe(48_000)
    expect(endpointPollDelay(3, () => 1)).toBe(72_000)
  })

  it('returns the base interval after a healthy result', () => {
    const poll = createEndpointPoll(() => 0.5)

    poll.noteResult(false)
    expect(poll.intervalMs()).toBe(ENDPOINT_POLL_BASE_MS)

    poll.noteResult(false)
    expect(poll.intervalMs()).toBe(30_000)

    poll.noteResult(true)
    expect(poll.intervalMs()).toBe(ENDPOINT_POLL_BASE_MS)
  })

  it('resets to the base interval on demand', () => {
    const poll = createEndpointPoll(() => 0.5)

    poll.noteResult(false)
    poll.noteResult(false)
    poll.noteResult(false)
    expect(poll.intervalMs()).toBe(60_000)

    poll.reset()
    expect(poll.intervalMs()).toBe(ENDPOINT_POLL_BASE_MS)
  })

  it('polls at most three times in a minute while offline', () => {
    vi.useFakeTimers()

    const poll = createEndpointPoll(() => 0.5)
    let polls = 0

    const tick = (): void => {
      polls += 1
      poll.noteResult(false)

      if (Date.now() >= 60_000) {
        return
      }

      setTimeout(tick, poll.intervalMs())
    }

    tick()
    vi.advanceTimersByTime(60_000)

    expect(polls).toBeLessThanOrEqual(3)
    expect(poll.intervalMs()).toBeLessThanOrEqual(ENDPOINT_POLL_MAX_MS)
  })
})
