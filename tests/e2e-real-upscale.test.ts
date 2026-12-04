import { describe, expect, it } from 'vitest'

import { REAL_UPSCALE_BUDGET_MS, realUpscaleCasesFor } from './e2e/cases/real-upscale.mjs'

describe('real upscale e2e case', () => {
  it('is disabled unless the flag is set', () => {
    expect(realUpscaleCasesFor(false)).toEqual([])
  })

  it('adds one real-engine case when enabled', () => {
    const cases = realUpscaleCasesFor(true)

    expect(cases).toHaveLength(1)
    expect(cases[0].name).toBe('real-upscale')
    expect(cases[0].serverEnv.UPSCALE_MOCK).toBeNull()
  })

  it('records a positive time budget', () => {
    expect(REAL_UPSCALE_BUDGET_MS).toBeGreaterThan(0)
  })
})
