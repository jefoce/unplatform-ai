import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createEndpointPoll,
  ENDPOINT_POLL_BASE_MS,
  ENDPOINT_POLL_MAX_MS,
  endpointPollDelay,
} from '@/lib/api/endpoint-poll'

function halfRandom(): number {
  return 0.5
}

function lowRandom(): number {
  return 0
}

function highRandom(): number {
  return 1
}

afterEach(() => {
  vi.useRealTimers()
})

describe('endpoint poll backoff', () => {
  it('doubles the delay from 15 s up to the 5 min cap', () => {
    expect(endpointPollDelay(1, halfRandom)).toBe(15_000)
    expect(endpointPollDelay(2, halfRandom)).toBe(30_000)
    expect(endpointPollDelay(3, halfRandom)).toBe(60_000)
    expect(endpointPollDelay(4, halfRandom)).toBe(120_000)
    expect(endpointPollDelay(5, halfRandom)).toBe(240_000)
    expect(endpointPollDelay(6, halfRandom)).toBe(300_000)
    expect(endpointPollDelay(20, halfRandom)).toBe(300_000)
  })

  it('keeps the jitter within a fifth of the step', () => {
    expect(endpointPollDelay(3, lowRandom)).toBe(48_000)
    expect(endpointPollDelay(3, highRandom)).toBe(72_000)
  })

  it('clamps the maximum jittered delay to the 5 min cap', () => {
    expect(endpointPollDelay(6, highRandom)).toBe(ENDPOINT_POLL_MAX_MS)
    expect(endpointPollDelay(20, highRandom)).toBe(ENDPOINT_POLL_MAX_MS)
  })

  it('returns the base interval after a healthy result', () => {
    const poll = createEndpointPoll(halfRandom)

    poll.noteResult(false)
    expect(poll.intervalMs()).toBe(ENDPOINT_POLL_BASE_MS)

    poll.noteResult(false)
    expect(poll.intervalMs()).toBe(30_000)

    poll.noteResult(true)
    expect(poll.intervalMs()).toBe(ENDPOINT_POLL_BASE_MS)
  })

  it('resets to the base interval on demand', () => {
    const poll = createEndpointPoll(halfRandom)

    poll.noteResult(false)
    poll.noteResult(false)
    poll.noteResult(false)
    expect(poll.intervalMs()).toBe(60_000)

    poll.reset()
    expect(poll.intervalMs()).toBe(ENDPOINT_POLL_BASE_MS)
  })

  it('bumps the reset version so a keyed interval callback reschedules', () => {
    const poll = createEndpointPoll(halfRandom)
    const before = poll.resetVersion()

    poll.noteResult(false)
    poll.noteResult(false)
    poll.reset()

    expect(poll.resetVersion()).toBe(before + 1)
    expect(poll.intervalMs()).toBe(ENDPOINT_POLL_BASE_MS)
  })

  it('polls at most three times in a minute while offline', () => {
    vi.useFakeTimers()

    const poll = createEndpointPoll(halfRandom)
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
