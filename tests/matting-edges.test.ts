import { describe, expect, it } from 'vitest'

import { edgeAlpha, hardEdgeAlpha, softEdgeAlpha } from '@/core/tools/matting/edges'

const RAMP_LENGTH = 256

function rampMask(): Float32Array {
  return Float32Array.from({ length: RAMP_LENGTH }, (_, index) => {
    return index / (RAMP_LENGTH - 1)
  })
}

describe('matting edge math', () => {
  it('keeps fractional alpha for the soft edge', () => {
    const alpha = softEdgeAlpha(rampMask())
    const middle = alpha[Math.floor(RAMP_LENGTH / 2)] ?? 0

    expect(alpha[0]).toBe(0)
    expect(alpha[RAMP_LENGTH - 1]).toBe(255)
    expect(middle).toBeGreaterThan(0)
    expect(middle).toBeLessThan(255)
  })

  it('cuts the hard edge at the threshold', () => {
    const alpha = hardEdgeAlpha(rampMask())
    const allowed = new Set([0, 255])

    expect(alpha[127]).toBe(0)
    expect(alpha[128]).toBe(255)

    expect(
      alpha.every((value) => {
        return allowed.has(value)
      }),
    ).toBe(true)
  })

  it('clamps mask values outside 0..1', () => {
    const alpha = softEdgeAlpha(Float32Array.from([-1, 0, 1, 2]))

    expect(Array.from(alpha)).toEqual([0, 0, 255, 255])
  })

  it('deviates from the hard edge by 63.5 alpha levels on the ramp', () => {
    const soft = softEdgeAlpha(rampMask())
    const hard = hardEdgeAlpha(rampMask())
    let total = 0

    for (const [index, value] of soft.entries()) {
      total += Math.abs(value - (hard[index] ?? 0))
    }

    const deviation = total / soft.length

    expect(deviation).toBeCloseTo(63.5, 5)
  })

  it('routes both modes through the same entry point', () => {
    const mask = rampMask()

    expect(Array.from(edgeAlpha({ mask, edge: 'soft' }))).toEqual(Array.from(softEdgeAlpha(mask)))
    expect(Array.from(edgeAlpha({ mask, edge: 'hard' }))).toEqual(Array.from(hardEdgeAlpha(mask)))
  })
})
