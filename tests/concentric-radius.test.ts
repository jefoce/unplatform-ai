import { describe, expect, it } from 'vitest'

import { innerRadius } from './e2e/lib/radius.mjs'

describe('innerRadius', () => {
  it('subtracts the parent inset from the parent radius', () => {
    expect(innerRadius(24, 4, 12)).toBe(20)
  })

  it('clamps to the control radius when the subtraction undershoots', () => {
    expect(innerRadius(16, 16, 12)).toBe(12)
  })
})
