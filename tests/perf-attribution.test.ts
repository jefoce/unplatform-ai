import { describe, expect, it } from 'vitest'

import { attributeLongTasks, topScriptFunctions } from './e2e/lib/perf-attribution.mjs'

interface TraceEvent {
  name: string
  cat?: string
  ts: number
  dur?: number
  pid: number
  tid: number
  ph: string
  args?: { data?: Record<string, unknown> }
}

const PID = 1
const TID = 2

function mark(name: string, ts: number): TraceEvent {
  return { name: `step:${name}`, cat: 'blink.user_timing', ts, pid: PID, tid: TID, ph: 'R' }
}

function frame(ts: number): TraceEvent {
  return { name: 'FireAnimationFrame', ts, dur: 0, pid: PID, tid: TID, ph: 'X' }
}

function task(ts: number, ms: number): TraceEvent {
  return { name: 'RunTask', ts, dur: ms * 1_000, pid: PID, tid: TID, ph: 'X' }
}

function work(name: string, ts: number, ms: number, data: Record<string, unknown>): TraceEvent {
  return { name, ts, dur: ms * 1_000, pid: PID, tid: TID, ph: 'X', args: { data } }
}

function scrollTrace(): TraceEvent[] {
  return [
    frame(0),
    mark('scroll', 900_000),
    task(1_000_000, 96),
    work('FunctionCall', 1_010_000, 80, {
      functionName: 'handleScroll',
      url: 'src/features/history/record-view.tsx',
      lineNumber: 41,
    }),
    mark('await-terminal', 1_900_000),
    task(2_000_000, 130),
    work('EvaluateScript', 2_010_000, 120, {
      functionName: 'renderGrid',
      url: 'src/features/tools/image-grid.tsx',
      lineNumber: 87,
    }),
    mark('settle', 2_900_000),
    task(3_000_000, 60),
    task(4_000_000, 20),
  ]
}

describe('attributeLongTasks', () => {
  it('prints the top three tasks with their step and call frame', () => {
    const text = attributeLongTasks(scrollTrace())

    expect(text).toContain('long task 130ms')
    expect(text).toContain('step=await-terminal')
    expect(text).toContain('frame=renderGrid src/features/tools/image-grid.tsx:88')
    expect(text).toContain('long task 96ms')
    expect(text).toContain('step=scroll')
    expect(text).toContain('frame=handleScroll src/features/history/record-view.tsx:42')
    expect(text).toContain('long task 60ms')
    expect(text).toContain('step=settle')
    expect(text).toContain('frame=none')
  })

  it('sorts by duration and stops at three', () => {
    const lines = attributeLongTasks(scrollTrace()).split('\n')

    expect(lines).toHaveLength(3)
    expect(lines[0]).toContain('130ms')
    expect(lines[1]).toContain('96ms')
    expect(lines[2]).toContain('60ms')
    expect(attributeLongTasks(scrollTrace())).not.toContain('20ms')
  })

  it('returns nothing when every task is under the threshold', () => {
    expect(attributeLongTasks([task(0, 40)])).toBe('')
  })
})

describe('topScriptFunctions', () => {
  it('ranks functions by self time and skips nested child time', () => {
    const events: TraceEvent[] = [
      frame(0),
      work('FunctionCall', 0, 10, { functionName: 'outer', url: 'a.ts', lineNumber: 9 }),
      work('FunctionCall', 2_000, 4, { functionName: 'inner', url: 'a.ts', lineNumber: 20 }),
      work('EvaluateScript', 20_000, 5, { functionName: 'evalFn', url: 'b.ts', lineNumber: 0 }),
    ]

    const lines = topScriptFunctions(events).split('\n')

    expect(lines).toHaveLength(3)
    expect(lines[0]).toContain('script self outer a.ts:10 6.0ms')
    expect(lines[1]).toContain('evalFn b.ts:1 5.0ms')
    expect(lines[2]).toContain('inner a.ts:21 4.0ms')
  })

  it('returns nothing without script events', () => {
    expect(topScriptFunctions([frame(0)])).toBe('')
  })
})
