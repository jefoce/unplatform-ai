import { describe, expect, it } from 'vitest'

import { formatPrice, formatUsd } from '../src/core/pricing/format'

const SUB_CENT_CASES: [number, string][] = [
  [0, '$0.00'],
  [0.0004, '$0.0004'],
  [0.004, '$0.004'],
  [0.008, '$0.008'],
  [0.009, '$0.009'],
  [0.01, '$0.01'],
  [0.036, '$0.04'],
  [1.5, '$1.50'],
]

describe('formatUsd', () => {
  for (const [value, expected] of SUB_CENT_CASES) {
    it(`formats ${String(value)} as ${expected}`, () => {
      expect(formatUsd(value)).toBe(expected)
    })
  }
})

describe('formatPrice', () => {
  it('reads a local run as Free', () => {
    expect(formatPrice({ usd: 0, priceSource: 'local' })).toBe('Free')
    expect(formatPrice({ usd: null, priceSource: 'local' })).toBe('Free')
  })

  it('reads a missing or unknown price as Unknown', () => {
    expect(formatPrice({ usd: null, priceSource: 'unknown' })).toBe('Unknown')
    expect(formatPrice({ usd: 0, priceSource: 'unknown' })).toBe('Unknown')
  })

  it('keeps $0.00 for a known free paid source', () => {
    expect(formatPrice({ usd: 0, priceSource: 'live' })).toBe('$0.00')
  })

  it('formats a sub-cent paid price', () => {
    expect(formatPrice({ usd: 0.008, priceSource: 'fallback' })).toBe('$0.008')
  })
})
