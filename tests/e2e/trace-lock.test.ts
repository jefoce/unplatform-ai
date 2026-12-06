import { describe, expect, it } from 'vitest'

import { isTracingCase, TRACING_CASES, withTraceLock } from './lib/trace-lock.mjs'

describe('isTracingCase', () => {
  it('runs every traced file alone', () => {
    for (const file of TRACING_CASES) {
      expect(isTracingCase({ file })).toBe(true)
    }
  })

  it('keeps a plain case in a shard', () => {
    expect(isTracingCase({ file: 'tests/e2e/cases/feed.mjs' })).toBe(false)
  })

  it('honors a case solo flag', () => {
    expect(isTracingCase({ file: 'tests/e2e/cases/feed.mjs', solo: true })).toBe(true)
  })
})

describe('withTraceLock', () => {
  it('starts one trace window at a time', async () => {
    let active = 0
    let peak = 0

    const window = async () => {
      active += 1
      peak = Math.max(peak, active)

      await new Promise((resolve) => {
        setTimeout(resolve, 5)
      })

      active -= 1
    }

    await Promise.all([withTraceLock(window), withTraceLock(window)])

    expect(peak).toBe(1)
  })
})
