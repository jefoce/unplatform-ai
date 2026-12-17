import { describe, expect, it } from 'vitest'

import { depthDotOf, hexDots } from '@/features/generator/generate/blur-depth-field'

describe('depth scan dots', () => {
  it('marks dots inside the focus band as accent and opaque', () => {
    const look = depthDotOf({ depth: 0.5, plane: 0.52 })

    expect(look.isAccent).toBe(true)
    expect(look.radius).toBe(1.5)
    expect(look.opacity).toBe(1)
  })

  it('fades outside dots down to the floor', () => {
    const near = depthDotOf({ depth: 0.4, plane: 0.5 })
    const far = depthDotOf({ depth: 0, plane: 1 })

    expect(near.isAccent).toBe(false)
    expect(near.radius).toBe(0.75)
    expect(far.opacity).toBe(0.15)
    expect(near.opacity).toBeGreaterThan(0.15)
  })

  it('offsets odd hex rows by half a step', () => {
    const dots = hexDots({ width: 24, height: 20, step: 12 })

    expect(dots).toEqual([
      { x: 6, y: 6 },
      { x: 18, y: 6 },
      { x: 12, y: 6 + 6 * Math.sqrt(3) },
    ])
  })
})
