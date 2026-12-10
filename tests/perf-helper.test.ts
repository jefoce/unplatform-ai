import { describe, expect, it } from 'vitest'

import { formatFrameReport, frameFailure, summarizeFrames } from './e2e/lib/perf-vsync.mjs'

const VSYNC_60 = 1000 / 60
const VSYNC_120 = 1000 / 120

function series(count: number, ms: number): number[] {
  return Array.from({ length: count }, () => {
    return ms
  })
}

describe('frameFailure', () => {
  it('passes an ideal 60 Hz series', () => {
    expect(frameFailure({ frames: series(120, VSYNC_60), vsync: VSYNC_60 })).toBeNull()
  })

  it('fails a 60 Hz series that holds one 40 ms spike', () => {
    const frames = series(60, VSYNC_60)

    frames[30] = 40

    expect(frameFailure({ frames, vsync: VSYNC_60, isCi: false })).toContain('dropped')
  })

  it('passes a high-refresh series', () => {
    expect(frameFailure({ frames: series(240, VSYNC_120), vsync: VSYNC_120 })).toBeNull()
  })

  it('fails when a long task over 50 ms runs', () => {
    expect(
      frameFailure({ frames: series(120, VSYNC_60), vsync: VSYNC_60, longTasks: [75] }),
    ).toContain('long task')
  })
})

describe('summarizeFrames', () => {
  it('counts a delta over 1.5 times the vsync interval as dropped', () => {
    const frames = series(100, VSYNC_60)

    frames[0] = VSYNC_60 * 1.6
    const stats = summarizeFrames(frames, VSYNC_60)

    expect(stats.dropped).toBe(1)
    expect(stats.droppedRatio).toBeCloseTo(0.01)
  })

  it('prints the vsync, percentiles, dropped count and long tasks', () => {
    const report = formatFrameReport('test', {
      frames: series(10, VSYNC_60),
      vsync: VSYNC_60,
      longTasks: [{ ms: 60 }],
    })

    expect(report).toContain('vsync=16.67ms')
    expect(report).toContain('p95=16.67ms')
    expect(report).toContain('dropped=0/10')
    expect(report).toContain('longTasks=1')
  })
})
