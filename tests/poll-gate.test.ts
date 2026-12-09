import { describe, expect, it } from 'vitest'

import { POLL_IDLE_AFTER_MS, POLL_IDLE_MS } from '@/core/constants'
import { pollIntervalMs, shouldPoll } from '@/lib/poll-gate'

const ACTIVE_MS = 30_000

describe('pollIntervalMs', () => {
  it('keeps the active interval while the app is busy', () => {
    expect(pollIntervalMs({ activeMs: ACTIVE_MS, idleForMs: 0 })).toBe(ACTIVE_MS)
    expect(pollIntervalMs({ activeMs: ACTIVE_MS, idleForMs: POLL_IDLE_AFTER_MS - 1 })).toBe(
      ACTIVE_MS,
    )
  })

  it('backs off to the idle interval once the app is idle', () => {
    expect(pollIntervalMs({ activeMs: ACTIVE_MS, idleForMs: POLL_IDLE_AFTER_MS })).toBe(
      POLL_IDLE_MS,
    )
  })

  it('never returns a faster interval than the active one', () => {
    expect(pollIntervalMs({ activeMs: 600_000, idleForMs: POLL_IDLE_AFTER_MS })).toBe(600_000)
  })
})

describe('shouldPoll', () => {
  const base = {
    activeMs: ACTIVE_MS,
    idleForMs: 0,
    lastRunAt: 0,
    now: ACTIVE_MS,
  }

  it('runs a poll once the active interval elapsed', () => {
    expect(shouldPoll({ ...base, isHidden: false })).toBe(true)
  })

  it('waits while the active interval has not elapsed', () => {
    expect(shouldPoll({ ...base, isHidden: false, now: ACTIVE_MS - 1 })).toBe(false)
  })

  it('never polls while the window is hidden', () => {
    expect(shouldPoll({ ...base, isHidden: true, now: 10 * POLL_IDLE_MS })).toBe(false)
  })

  it('waits the idle interval after the app went idle', () => {
    const idle = { ...base, idleForMs: POLL_IDLE_AFTER_MS, isHidden: false, lastRunAt: 0 }

    expect(shouldPoll({ ...idle, now: ACTIVE_MS })).toBe(false)
    expect(shouldPoll({ ...idle, now: POLL_IDLE_MS })).toBe(true)
  })
})
