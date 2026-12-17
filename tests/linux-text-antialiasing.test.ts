import { describe, expect, it } from 'vitest'

import { BASE_CHROME_FLAGS, greenExcess } from './e2e/lib/chrome-flags.mjs'
import { GREEN_LIMIT } from './e2e/lib/field-audit.mjs'

describe('green audit', () => {
  it('flags the Linux CI field pixel as green', () => {
    // The white 1:1 chip renders with an LCD fringe on Linux CI.
    expect(greenExcess([213, 234, 221])).toBeGreaterThan(GREEN_LIMIT)
  })

  it('reads a grayscale edge as neutral', () => {
    expect(greenExcess([213, 213, 214])).toBeLessThanOrEqual(GREEN_LIMIT)
  })
})

describe('Chrome launch flags', () => {
  it('disables LCD text so white glyphs have no color fringe', () => {
    expect(BASE_CHROME_FLAGS).toContain('--disable-lcd-text')
  })
})
