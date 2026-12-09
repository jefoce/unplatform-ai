import { describe, expect, it } from 'vitest'

import { perRunCost } from '../src/core/pricing/formulas'

describe('perRunCost', () => {
  it('returns null when the per_run key is missing', () => {
    expect(perRunCost({ table: {}, units: 1 })).toBeNull()
  })

  it('keeps a zero per-run price', () => {
    const result = perRunCost({ table: { per_run: 0 }, units: 2, runs: 3 })

    expect(result?.total).toBe(0)
    expect(result?.unit).toBe('run')
  })

  it('multiplies the flat price by the run count', () => {
    const result = perRunCost({ table: { per_run: 2 }, units: 4, runs: 2 })

    expect(result?.total).toBe(4)
    expect(result?.perUnit).toBe(1)
  })
})
