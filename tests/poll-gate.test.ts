import { describe, expect, it } from 'vitest'

import { POLL_IDLE_AFTER_MS, POLL_IDLE_MS, pollIntervalMs } from '@/lib/poll-gate'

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
