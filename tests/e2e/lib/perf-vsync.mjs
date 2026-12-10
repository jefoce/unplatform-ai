const DROP_FACTOR = 1.5
const DROPPED_RATIO_MAX = 0.01
const LONG_TASK_MS = 50

/**
 * Measures the idle median rAF interval, the display's vsync in ms.
 */
export async function measureVsync(driver, params = {}) {
  const { frames = 60 } = params

  const value = await driver.evaluate(`new Promise((resolve) => {
    const deltas = []
    let last = performance.now()
    let handle = 0
    let timeout = 0
    const finish = () => {
      cancelAnimationFrame(handle)
      clearTimeout(timeout)
      const sorted = deltas.slice(1).sort((left, right) => left - right)
      resolve(sorted.length === 0 ? 0 : sorted[Math.floor(sorted.length / 2)])
    }
    const tick = (now) => {
      deltas.push(now - last)
      last = now
      if (deltas.length >= ${String(frames)}) {
        finish()
        return
      }
      handle = requestAnimationFrame(tick)
    }
    handle = requestAnimationFrame(tick)
    timeout = setTimeout(finish, ${String(frames * 50)})
  })`)

  return Number(value)
}

/**
 * Records rAF deltas and long tasks until `stopFrameSampler`.
 * Returns the page and node clocks so a case can bucket frames by phase.
 */
export async function startFrameSampler(driver) {
  return driver.evaluate(`(() => {
    const perf = {
      frames: [],
      longTasks: [],
      last: performance.now(),
      running: true,
      handle: 0,
      observer: null,
    }
    const tick = (now) => {
      if (!perf.running) {
        return
      }
      perf.frames.push({ at: now, ms: now - perf.last })
      perf.last = now
      perf.handle = requestAnimationFrame(tick)
    }
    perf.handle = requestAnimationFrame(tick)
    try {
      perf.observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          perf.longTasks.push({ at: entry.startTime, ms: Math.round(entry.duration) })
        }
      })
      perf.observer.observe({ entryTypes: ['longtask'] })
    } catch {
      perf.observer = null
    }
    window.__framePerf = perf
    return { pageStart: performance.now(), nodeStart: Date.now() }
  })()`)
}

/**
 * Stops the sampler and returns its frames and long tasks.
 */
export async function stopFrameSampler(driver) {
  return driver.evaluate(`(() => {
    const perf = window.__framePerf
    if (perf === undefined) {
      return null
    }
    perf.running = false
    cancelAnimationFrame(perf.handle)
    if (perf.observer !== null) {
      perf.observer.disconnect()
    }
    return { frames: perf.frames.slice(1), longTasks: perf.longTasks }
  })()`)
}

function deltasOf(frames) {
  return frames.map((frame) => {
    return typeof frame === 'number' ? frame : frame.ms
  })
}

function longTaskMsOf(longTasks) {
  return longTasks.map((task) => {
    return typeof task === 'number' ? task : task.ms
  })
}

function rounded(value) {
  return Number(value.toFixed(2))
}

/**
 * Percentiles and dropped-frame count against 1.5 times the vsync interval.
 */
export function summarizeFrames(frames, vsync) {
  const deltas = deltasOf(frames)
  const sorted = [...deltas].sort((left, right) => {
    return left - right
  })
  const at = (rank) => {
    return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * rank))] ?? 0
  }
  const dropMs = vsync * DROP_FACTOR
  const dropped = deltas.filter((ms) => {
    return ms > dropMs
  }).length

  return {
    count: deltas.length,
    vsync: rounded(vsync),
    dropMs: rounded(dropMs),
    p50: rounded(at(0.5)),
    p95: rounded(at(0.95)),
    max: rounded(sorted[sorted.length - 1] ?? 0),
    dropped,
    droppedRatio: deltas.length === 0 ? 0 : dropped / deltas.length,
  }
}

/**
 * Null when dropped frames stay at 1 percent or less and no long task runs,
 * otherwise the failure message.
 */
export function frameFailure(params) {
  const { frames, vsync, longTasks = [] } = params
  const stats = summarizeFrames(frames, vsync)

  if (stats.count === 0) {
    return 'The frame sampler collected no frames'
  }

  if (!(vsync > 0)) {
    return `The idle vsync interval is ${String(stats.vsync)} ms`
  }

  if (stats.droppedRatio > DROPPED_RATIO_MAX) {
    return `The run dropped ${String(stats.dropped)} of ${String(stats.count)} frames over ${String(stats.dropMs)} ms (vsync ${String(stats.vsync)} ms, p95 ${String(stats.p95)} ms)`
  }

  const slow = longTaskMsOf(longTasks).filter((ms) => {
    return ms > LONG_TASK_MS
  })

  if (slow.length > 0) {
    return `The run recorded ${String(slow.length)} long task(s) over ${String(LONG_TASK_MS)} ms, worst ${String(Math.max(...slow))} ms`
  }

  return null
}

/**
 * One report line: vsync, percentiles, dropped count and long tasks.
 */
export function formatFrameReport(label, params) {
  const { frames, vsync, longTasks = [] } = params
  const stats = summarizeFrames(frames, vsync)
  const tasks = longTaskMsOf(longTasks)

  return `${label}: vsync=${String(stats.vsync)}ms drop=${String(stats.dropMs)}ms p50=${String(stats.p50)}ms p95=${String(stats.p95)}ms max=${String(stats.max)}ms dropped=${String(stats.dropped)}/${String(stats.count)} longTasks=${String(tasks.length)} worstLongTask=${String(tasks.length > 0 ? Math.max(...tasks) : 0)}ms`
}
