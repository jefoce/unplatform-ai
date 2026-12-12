import { describe, expect, it } from 'vitest'

import {
  frameFailure,
  mainThreadLimitOf,
  summarizeLayout,
  summarizeMainThread,
} from './e2e/lib/perf-vsync.mjs'
import { CI_LIMITS } from './e2e/perf-limits.mjs'

interface TraceEvent {
  name: string
  ts: number
  dur: number
  pid: number
  tid: number
  ph: string
}

const PID = 1
const TID = 2
const FRAME_MS = 16
const VSYNC_60 = 1000 / 60
const CASE_KEYS = ['idle', 'history-scroll', 'tool-run'] as const

function frameEvent(ts: number): TraceEvent {
  return { name: 'FireAnimationFrame', ts, dur: 0, pid: PID, tid: TID, ph: 'X' }
}

function workEvent(ts: number, name: string, ms: number, pid = PID, tid = TID): TraceEvent {
  return { name, ts, dur: ms * 1_000, pid, tid, ph: 'X' }
}

/**
 * A synthetic trace with one trace-derived frame boundary per interval.
 * Each frame carries a RunTask and a nested FunctionCall of the same length.
 */
function traceOf(workPerFrame: number[], layoutPerFrame: number[] = []): TraceEvent[] {
  const starts: number[] = []
  let ts = 0

  for (const ms of workPerFrame) {
    starts.push(ts)
    ts += Math.max(FRAME_MS, ms + 1) * 1_000
  }

  starts.push(ts)

  const events = starts.map(frameEvent)

  for (const [index, ms] of workPerFrame.entries()) {
    const start = starts[index] ?? 0

    events.push(workEvent(start, 'RunTask', ms))
    events.push(workEvent(start, 'FunctionCall', ms))

    const layoutMs = layoutPerFrame[index] ?? 0

    if (layoutMs > 0) {
      events.push(workEvent(start, 'Layout', layoutMs))
    }
  }

  return events
}

function seriesOf(count: number, ms: number): number[] {
  return Array.from({ length: count }, () => {
    return ms
  })
}

function dropSample(): number[] {
  const frames = seriesOf(60, VSYNC_60)

  frames[30] = 40

  return frames
}

describe('summarizeMainThread', () => {
  it('counts scripting per frame from the trace frame boundaries', () => {
    const stats = summarizeMainThread(traceOf(seriesOf(20, 2)))

    expect(stats?.count).toBe(20)
    expect(stats?.p50).toBe(2)
    expect(stats?.p95).toBe(2)
    expect(stats?.total).toBe(40)
    expect(stats?.busyFrames).toBe(20)
  })

  it('merges nested events so one task counts once', () => {
    const stats = summarizeMainThread(traceOf([6]))

    expect(stats?.max).toBe(6)
  })

  it('reports a p95 across frames', () => {
    const stats = summarizeMainThread(traceOf([...seriesOf(19, 2), 6]))

    expect(stats?.max).toBe(6)
    expect(stats?.p95).toBeGreaterThan(2)
  })

  it('ignores events from another renderer thread', () => {
    const events = [...traceOf([2]), workEvent(0, 'RunTask', 8, PID + 1, TID + 1)]
    const stats = summarizeMainThread(events)

    expect(stats?.max).toBe(2)
  })

  it('returns null when the trace has no frame boundaries', () => {
    expect(summarizeMainThread([workEvent(0, 'RunTask', 4)])).toBeNull()
  })
})

describe('summarizeLayout', () => {
  it('counts layout events and their per-frame duration', () => {
    const stats = summarizeLayout(traceOf([2, 2, 2], [0, 3, 0]))

    expect(stats?.events).toBe(1)
    expect(stats?.max).toBe(3)
    expect(stats?.busyFrames).toBe(1)
  })

  it('reports no layout for a video-only sample', () => {
    const stats = summarizeLayout(traceOf(seriesOf(10, 1)))

    expect(stats?.events).toBe(0)
    expect(stats?.p95).toBe(0)
  })
})

describe('frameFailure policy', () => {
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

  it('selects the p95 limit per case key', () => {
    const frames = seriesOf(120, VSYNC_60)

    const overIdle = frameFailure({
      frames,
      vsync: VSYNC_60,
      mainThread: { p95: 7, max: 7 },
      caseKey: 'idle',
      isCi: false,
    })

    const sameForToolRun = frameFailure({
      frames,
      vsync: VSYNC_60,
      mainThread: { p95: 7, max: 7 },
      caseKey: 'tool-run',
      isCi: false,
    })

    expect(overIdle).toContain('over 6 ms')
    expect(sameForToolRun).toBeNull()
  })

  it('uses an explicit CI limit for a case key', () => {
    const original = CI_LIMITS.mainThreadP95

    CI_LIMITS.mainThreadP95 = { idle: 3 }

    try {
      expect(mainThreadLimitOf('idle', true)).toBe(3)
    } finally {
      CI_LIMITS.mainThreadP95 = original
    }
  })

  it('fails a 40 ms per-frame spike for every case key', () => {
    const frames = seriesOf(120, VSYNC_60)
    const busy = summarizeMainThread(traceOf(seriesOf(120, 40)))

    for (const caseKey of CASE_KEYS) {
      const failure = frameFailure({
        frames,
        vsync: VSYNC_60,
        mainThread: busy,
        caseKey,
        isCi: true,
      })

      expect(failure).toContain('main thread')
    }
  })

  it('passes a healthy 2 ms p95 under every case key', () => {
    const frames = seriesOf(120, VSYNC_60)
    const healthy = summarizeMainThread(traceOf(seriesOf(120, 2)))

    for (const caseKey of CASE_KEYS) {
      expect(
        frameFailure({ frames, vsync: VSYNC_60, mainThread: healthy, caseKey, isCi: true }),
      ).toBeNull()
    }
  })
})
