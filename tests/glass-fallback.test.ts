import { describe, expect, it } from 'vitest'

import { FALLBACK_P95_MS } from '@/core/constants'
import { p95, shouldFallback } from '@/lib/glass-fallback'

const FRAME_60_HZ_MS = 1000 / 60

function steadyFrames(count: number): number[] {
  return Array.from({ length: count }, () => {
    return FRAME_60_HZ_MS
  })
}

describe('p95', () => {
  it('measures a steady 60 Hz series at the frame duration', () => {
    expect(p95(steadyFrames(120))).toBeCloseTo(FRAME_60_HZ_MS, 5)
  })

  it('returns zero for an empty series', () => {
    expect(p95([])).toBe(0)
  })

  it('takes the nearest rank when the tail is slow', () => {
    const frames = [
      ...steadyFrames(90),
      ...Array.from({ length: 10 }, () => {
        return 40
      }),
    ]

    expect(p95(frames)).toBe(40)
  })
})

describe('shouldFallback', () => {
  it('keeps Full at a steady 60 Hz', () => {
    expect(shouldFallback(p95(steadyFrames(120)))).toBe(false)
  })

  it('drops Full above the bound and not at it', () => {
    expect(shouldFallback(FALLBACK_P95_MS + 1)).toBe(true)
    expect(shouldFallback(FALLBACK_P95_MS)).toBe(false)
  })
})
