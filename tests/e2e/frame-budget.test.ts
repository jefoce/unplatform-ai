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
    expect(dragFrameFailure(sample(8, 40, 16.7), false, false)).toContain('dropped')
  })

  it('reports a drop without failing inside CI', () => {
    expect(dragFrameFailure(sample(8, 40, 16.7), false, true)).toBeNull()
  })

  it('passes the strict budget for a 16.7 ms run at 60 Hz', () => {
    expect(dragFrameFailure(sample(0, 40, 16.7), true)).toBeNull()
  })

  it('fails the strict budget when the p95 is over a 60 Hz frame', () => {
    expect(dragFrameFailure(sample(8, 40, 16.7), true)).toContain('p95')
  })
})
