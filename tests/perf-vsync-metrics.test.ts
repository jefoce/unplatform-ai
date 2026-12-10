import { describe, expect, it } from 'vitest'

import { frameFailure, summarizeLayout, summarizeMainThread } from './e2e/lib/perf-vsync.mjs'

interface TraceEvent {
  name: string
  ts: number
  dur: number
  pid: number
  tid: number
  ph: string
}

interface FrameSample {
  at: number
  ms: number
}

const ANCHOR = { traceUs: 1_000, pageMs: 0, pid: 1, tid: 2 }
const VSYNC_60 = 1000 / 60

function framesOf(count: number, ms: number): FrameSample[] {
  return Array.from({ length: count }, (_, index) => {
    return { at: (index + 1) * ms, ms }
  })
}

function eventAt(pageMs: number, name: string, ms: number, pid = 1, tid = 2): TraceEvent {
  return { name, ts: 1_000 + pageMs * 1_000, dur: ms * 1_000, pid, tid, ph: 'X' }
}

function seriesOf(count: number, ms: number): number[] {
  return Array.from({ length: count }, () => {
    return ms
  })
}

describe('summarizeMainThread', () => {
  it('counts scripting, style and layout per frame', () => {
    const frames = framesOf(10, 16)
    const events = frames.map((_, index) => {
      return eventAt(index * 16 + 2, 'RunTask', 4)
    })
    const stats = summarizeMainThread(events, frames, ANCHOR)

    expect(stats?.p95).toBe(4)
    expect(stats?.total).toBe(40)
    expect(stats?.busyFrames).toBe(10)
  })

  it('merges nested events so one task counts once', () => {
    const frames = framesOf(1, 16)
    const events = [
      eventAt(2, 'RunTask', 6),
      eventAt(3, 'FunctionCall', 4),
      eventAt(5, 'Layout', 2),
    ]
    const stats = summarizeMainThread(events, frames, ANCHOR)

    expect(stats?.max).toBe(6)
  })

  it('ignores events from another renderer thread', () => {
    const frames = framesOf(1, 16)
    const events = [eventAt(2, 'RunTask', 8, 9, 9)]
    const stats = summarizeMainThread(events, frames, ANCHOR)

    expect(stats?.max).toBe(0)
  })

  it('returns null without a trace anchor', () => {
    expect(summarizeMainThread([], framesOf(3, 16), null)).toBeNull()
  })
})

describe('summarizeLayout', () => {
  it('reports no layout for a video-only sample', () => {
    const frames = framesOf(10, 16)
    const events = frames.map((_, index) => {
      return eventAt(index * 16 + 2, 'RunTask', 1)
    })
    const stats = summarizeLayout(events, frames, ANCHOR)

    expect(stats?.p95).toBe(0)
  })

  it('reports layout ms on the frame that laid out', () => {
    const frames = framesOf(10, 16)
    const events = [eventAt(2, 'Layout', 3)]
    const stats = summarizeLayout(events, frames, ANCHOR)

    expect(stats?.max).toBe(3)
    expect(stats?.busyFrames).toBe(1)
  })
})

describe('frameFailure policy', () => {
  function dropSample(): number[] {
    const frames = seriesOf(60, VSYNC_60)

    frames[30] = 40

    return frames
  }

  it('reports a drop without failing under CI', () => {
    expect(frameFailure({ frames: dropSample(), vsync: VSYNC_60, isCi: true })).toBeNull()
  })

  it('fails a drop outside CI', () => {
    expect(frameFailure({ frames: dropSample(), vsync: VSYNC_60, isCi: false })).toContain(
      'dropped',
    )
  })

  it('fails a long task under CI', () => {
    const failure = frameFailure({
      frames: seriesOf(120, VSYNC_60),
      vsync: VSYNC_60,
      longTasks: [75],
      isCi: true,
    })

    expect(failure).toContain('long task')
  })

  it('fails a main-thread p95 over the budget under CI', () => {
    const failure = frameFailure({
      frames: seriesOf(120, VSYNC_60),
      vsync: VSYNC_60,
      mainThread: { p95: 40, max: 44 },
      isCi: true,
    })

    expect(failure).toContain('main thread')
  })

  it('passes a main-thread p95 under the budget', () => {
    const failure = frameFailure({
      frames: seriesOf(120, VSYNC_60),
      vsync: VSYNC_60,
      mainThread: { p95: 10, max: 12 },
      isCi: false,
    })

    expect(failure).toBeNull()
  })
})
