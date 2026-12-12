import { describe, expect, it } from 'vitest'

import { formatBalance, formatPrice, formatRate, formatUsd } from '../src/core/pricing/format'

const MONEY_CASES: [number, string][] = [
  [0, '$0.00'],
  [0.0004, '<$0.001'],
  [0.0005, '$0.001'],
  [0.0045, '$0.005'],
  [0.00834, '$0.008'],
  [0.009, '$0.009'],
  [0.01, '$0.01'],
  [0.036, '$0.036'],
  [0.25, '$0.25'],
  [0.999, '$0.999'],
  [1, '$1.00'],
  [1.5, '$1.50'],
  [14.634, '$14.63'],
  [123.4567, '$123.46'],
]

describe('formatUsd', () => {
  for (const [value, expected] of MONEY_CASES) {
    it(`formats ${String(value)} as ${expected}`, () => {
      expect(formatUsd(value)).toBe(expected)
    })
  }
})

describe('formatBalance', () => {
  it('keeps two decimals for account amounts', () => {
    expect(formatBalance(0.004)).toBe('$0.00')
    expect(formatBalance(1.234)).toBe('$1.23')
    expect(formatBalance(123.4567)).toBe('$123.46')
  })
})

describe('formatRate', () => {
  it('keeps at most three decimals', () => {
    expect(formatRate(0.0045)).toBe('$0.005/s')
    expect(formatRate(14.634)).toBe('$14.63/s')
  })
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
