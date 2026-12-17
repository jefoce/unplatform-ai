import { describe, expect, it } from 'vitest'

import { REAL_UPSCALE_BUDGET_MS, realUpscaleCasesFor } from './e2e/cases/real-upscale.mjs'

describe('real upscale e2e case', () => {
  it('is disabled unless the flag is set', () => {
    expect(realUpscaleCasesFor(false)).toEqual([])
  })

  it('adds one real-engine case when enabled', () => {
    const cases = realUpscaleCasesFor(true)
    const [entry] = cases

    if (entry === undefined) {
      throw new Error('Expected one real upscale case')
    }

    expect(cases).toHaveLength(1)
    expect(entry.name).toBe('real-upscale')
    expect(entry.serverEnv.UPSCALE_MOCK).toBeNull()
  })

  it('records a positive time budget', () => {
    expect(REAL_UPSCALE_BUDGET_MS).toBeGreaterThan(0)
  })
})
