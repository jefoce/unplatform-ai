import { describe, expect, it } from 'vitest'

import { formatStartPrice, formatStartPriceLabel } from '../src/core/pricing/format'

describe('formatStartPrice', () => {
  it('drops the from word and appends a plus to a discounted per-second rate', () => {
    expect(formatStartPrice({ usd: 0.03, isApproximate: false, unit: 'second' })).toBe('$0.03/s+')
  })

  it('keeps an image price exact without a unit suffix', () => {
    expect(formatStartPrice({ usd: 0.034, isApproximate: false, unit: 'image' })).toBe('$0.034+')
  })

  it('keeps one leading estimate mark on a token estimate', () => {
    expect(formatStartPrice({ usd: 0.067, isApproximate: true, unit: 'second' })).toBe(
      '≈ $0.067/s+',
    )
  })
})

describe('formatStartPriceLabel', () => {
  it('spells a per-second starting price for a screen reader', () => {
    expect(formatStartPriceLabel({ usd: 0.03, isApproximate: false, unit: 'second' })).toBe(
      'from $0.03 per second',
    )
  })

  it('spells an image starting price for a screen reader', () => {
    expect(formatStartPriceLabel({ usd: 0.034, isApproximate: false, unit: 'image' })).toBe(
      'from $0.034 per image',
    )
  })
})
