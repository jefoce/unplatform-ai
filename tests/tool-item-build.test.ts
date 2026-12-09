import { describe, expect, it } from 'vitest'

import { newToolPriceSource, priceSourceForTool } from '../src/core/pricing/source'
import { ZERO_GENERATION_COST, ZERO_IMAGE_COST } from '../src/server/jobs/tool-item-build'

describe('local tool cost', () => {
  it('records both zero cost shapes as local and free', () => {
    expect(ZERO_IMAGE_COST.priceSource).toBe('local')
    expect(ZERO_IMAGE_COST.actualUsd).toBe(0)
    expect(ZERO_GENERATION_COST.priceSource).toBe('local')
    expect(ZERO_GENERATION_COST.actualUsd).toBe(0)
  })

  it('reads an old builtin unknown record as local', () => {
    expect(priceSourceForTool('builtin', 'unknown')).toBe('local')
  })

  it('keeps a custom source', () => {
    expect(priceSourceForTool('custom', 'fallback')).toBe('fallback')
    expect(priceSourceForTool('custom', 'unknown')).toBe('unknown')
  })
})

describe('new tool price source', () => {
  it('marks a builtin engine local', () => {
    expect(newToolPriceSource('builtin', null)).toBe('local')
  })

  it('marks a priced custom engine fallback', () => {
    expect(newToolPriceSource('custom', 2.5)).toBe('fallback')
  })

  it('marks an unpriced custom engine unknown', () => {
    expect(newToolPriceSource('custom', null)).toBe('unknown')
  })
})
