import { afterEach, describe, expect, it } from 'vitest'

import {
  formatFrameReport,
  frameFailure,
  perfThrottleRate,
  summarizeFrames,
  withPerfThrottle,
} from './e2e/lib/perf-vsync.mjs'

const VSYNC_60 = 1000 / 60
const VSYNC_120 = 1000 / 120

function series(count: number, ms: number): number[] {
  return Array.from({ length: count }, () => {
    return ms
  })
}

describe('perfThrottleRate', () => {
  const savedCi = process.env.CI
  const savedThrottle = process.env.E2E_CPU_THROTTLE

  afterEach(() => {
    if (savedCi === undefined) {
      delete process.env.CI
    } else {
      process.env.CI = savedCi
    }

    if (savedThrottle === undefined) {
      delete process.env.E2E_CPU_THROTTLE
    } else {
      process.env.E2E_CPU_THROTTLE = savedThrottle
    }
  })

  it('runs a CI perf job unthrottled without the override', () => {
    process.env.CI = '1'
    delete process.env.E2E_CPU_THROTTLE

    expect(perfThrottleRate()).toBe(1)
  })

  it('keeps the explicit local CI-like throttle', () => {
    delete process.env.CI
    process.env.E2E_CPU_THROTTLE = '4'

    expect(perfThrottleRate()).toBe(4)
  })
})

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

describe('frameFailure under a CPU throttle', () => {
  const savedThrottle = process.env.E2E_CPU_THROTTLE

  afterEach(() => {
    if (savedThrottle === undefined) {
      delete process.env.E2E_CPU_THROTTLE
    } else {
      process.env.E2E_CPU_THROTTLE = savedThrottle
    }
  })

  it('passes a 52 ms wall task that is 13 ms of CPU at 4x', () => {
    process.env.E2E_CPU_THROTTLE = '4'

    expect(
      frameFailure({ frames: series(120, VSYNC_60), vsync: VSYNC_60, longTasks: [{ ms: 52 }] }),
    ).toBeNull()
  })

  it('fails a real 60 ms task measured at 4x', () => {
    process.env.E2E_CPU_THROTTLE = '4'

    expect(
      frameFailure({ frames: series(120, VSYNC_60), vsync: VSYNC_60, longTasks: [{ ms: 240 }] }),
    ).toContain('long task')
  })

  it('blocks one dropped frame at throttle 1', () => {
    delete process.env.CI
    process.env.E2E_CPU_THROTTLE = '1'
    const frames = series(60, VSYNC_60)

    frames[30] = 40

    expect(frameFailure({ frames, vsync: VSYNC_60, isCi: false })).toContain('dropped')
  })

  it('does not block one dropped frame at throttle 4', () => {
    delete process.env.CI
    process.env.E2E_CPU_THROTTLE = '4'
    const frames = series(60, VSYNC_60)

    frames[30] = 40

    expect(frameFailure({ frames, vsync: VSYNC_60, isCi: false })).toBeNull()
  })

  it('does not block one dropped frame in CI', () => {
    delete process.env.E2E_CPU_THROTTLE

    const frames = series(60, VSYNC_60)

    frames[30] = 40

    expect(frameFailure({ frames, vsync: VSYNC_60, isCi: true })).toBeNull()
  })
})

describe('withPerfThrottle', () => {
  it('restores the CPU rate after the case', async () => {
    const rates: number[] = []

    const driver = {
      setCpuThrottling: async (rate: number) => {
        rates.push(rate)
      },
    }

    const wrapped = withPerfThrottle(async () => {
      return 'done'
    })

    await expect(wrapped({ driver })).resolves.toBe('done')
    expect(rates).toEqual([perfThrottleRate(), 1])
  })

  it('keeps the case error when the session vanished before restore', async () => {
    let calls = 0

    const driver = {
      setCpuThrottling: async () => {
        calls += 1

        if (calls === 2) {
          throw new Error('Session with given id not found')
        }
      },
    }

    const wrapped = withPerfThrottle(async () => {
      throw new Error('case failed')
    })

    await expect(wrapped({ driver })).rejects.toThrow('case failed')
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
