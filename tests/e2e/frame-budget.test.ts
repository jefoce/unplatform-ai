import { describe, expect, it } from 'vitest'

import { dragFrameFailure } from './lib/frame-budget.mjs'

function sample(overFrames: number, slowMs: number, fastMs: number): number[] {
  return Array.from({ length: 100 }, (_, index) => {
    return index < overFrames ? slowMs : fastMs
  })
}

describe('dragFrameFailure', () => {
  it('passes a vsync sample where the p95 is at the frame interval', () => {
    const frames = Array.from({ length: 105 }, (_, index) => {
      return index % 2 === 0 ? 16.6 : 16.8
    })

    expect(dragFrameFailure(frames, false)).toBeNull()
  })

  it('passes when five percent of frames take over 33 ms', () => {
    expect(dragFrameFailure(sample(5, 40, 16.7), false)).toBeNull()
  })

  it('fails when more than five percent of frames take over 33 ms', () => {
    expect(dragFrameFailure(sample(8, 40, 16.7), false)).toContain('dropped')
  })

  it('keeps the strict 16 ms p95 budget for the local perf run', () => {
    expect(dragFrameFailure(sample(8, 40, 16.7), true)).toContain('p95')
  })
})
