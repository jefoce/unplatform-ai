const DROP_FACTOR = 1.5
const DROPPED_RATIO_MAX = 0.01
const LONG_TASK_MS = 50
const MAIN_THREAD_P95_MS = 25
const ANCHOR_MARK = 'e2e-perf-anchor'
const TRACE_WAIT_MS = 5_000

const SCRIPTING_EVENTS = [
  'RunTask',
  'ThreadControllerImpl::RunTask',
  'EventDispatch',
  'FunctionCall',
  'TimerFire',
  'FireAnimationFrame',
  'XHRLoad',
  'RunMicrotasks',
  'EvaluateScript',
]
const STYLE_EVENTS = ['UpdateLayoutTree']
const LAYOUT_EVENTS = ['Layout']
const MAIN_THREAD_EVENTS = new Set([...SCRIPTING_EVENTS, ...STYLE_EVENTS, ...LAYOUT_EVENTS])
const LAYOUT_EVENT_SET = new Set(LAYOUT_EVENTS)

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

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
 * Starts a devtools.timeline trace and a page clock mark to align it to rAF.
 * Stop it with stopTrace.
 */
export async function startTrace(driver) {
  // A failed case can leave the browser-wide trace open for the next one.
  await driver.send('Tracing.end').catch(() => null)

  const events = []
  let markComplete = () => {}
  const complete = new Promise((resolve) => {
    markComplete = resolve
  })
  const offData = driver.on('Tracing.dataCollected', (payload) => {
    events.push(...payload.value)
  })
  const offComplete = driver.on('Tracing.tracingComplete', markComplete)

  await driver.send('Tracing.start', {
    categories: 'devtools.timeline,blink.user_timing',
    transferMode: 'ReportEvents',
  })

  const pageMs = await driver.evaluate(`(() => {
    const now = performance.now()
    performance.mark(${JSON.stringify(ANCHOR_MARK)})
    return now
  })()`)

  return { events, complete, offData, offComplete, pageMs }
}

function findAnchor(events, pageMs) {
  const mark = events.find((event) => {
    return event.name === 'TimeStamp' && event.args?.data?.name === ANCHOR_MARK
  })

  if (mark === undefined) {
    return null
  }

  return { traceUs: mark.ts, pageMs, pid: mark.pid, tid: mark.tid }
}

/**
 * Stops the trace and returns its events plus the page clock anchor.
 */
export async function stopTrace(driver, handle) {
  await driver.send('Tracing.end')
  await Promise.race([handle.complete, delay(TRACE_WAIT_MS)])
  handle.offData()
  handle.offComplete()

  return {
    events: handle.events,
    anchor: findAnchor(handle.events, handle.pageMs),
  }
}

/**
 * Main-thread paint events during the trace. A playing video on its own
 * compositor layer should leave this near zero.
 */
export function countPaints(events, anchor) {
  return events.filter((event) => {
    const isPaint = event.name === 'Paint' || event.name === 'PrePaint'
    const isPageThread = anchor === null || (event.pid === anchor.pid && event.tid === anchor.tid)

    return isPaint && isPageThread
  }).length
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

function mergeIntervals(intervals) {
  if (intervals.length === 0) {
    return []
  }

  const sorted = [...intervals].sort((left, right) => {
    return left.start - right.start
  })
  const merged = [{ start: sorted[0].start, end: sorted[0].end }]

  for (const interval of sorted.slice(1)) {
    const last = merged[merged.length - 1]

    if (interval.start <= last.end) {
      last.end = Math.max(last.end, interval.end)
    } else {
      merged.push({ start: interval.start, end: interval.end })
    }
  }

  return merged
}

function overlapMs(intervals, start, end) {
  let total = 0

  for (const interval of intervals) {
    if (interval.end <= start) {
      continue
    }

    if (interval.start >= end) {
      break
    }

    total += Math.min(interval.end, end) - Math.max(interval.start, start)
  }

  return total
}

function percentileOf(values, ratio) {
  if (values.length === 0) {
    return 0
  }

  const sorted = [...values].sort((left, right) => {
    return left - right
  })

  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))]
}

/**
 * Per-frame time for the named trace events, in page milliseconds.
 * Nested events merge so one task counts once. Null without an anchor.
 */
function summarizeWork(events, frames, anchor, names) {
  if (anchor === null || frames.length === 0) {
    return null
  }

  const intervals = []

  for (const event of events) {
    if (event.ph !== 'X' || typeof event.dur !== 'number' || event.dur <= 0) {
      continue
    }

    if (event.pid !== anchor.pid || event.tid !== anchor.tid || !names.has(event.name)) {
      continue
    }

    const start = (event.ts - anchor.traceUs) / 1000 + anchor.pageMs

    intervals.push({ start, end: start + event.dur / 1000 })
  }

  const merged = mergeIntervals(intervals)
  const perFrame = frames.map((frame) => {
    return overlapMs(merged, frame.at - frame.ms, frame.at)
  })

  return {
    count: perFrame.length,
    p50: rounded(percentileOf(perFrame, 0.5)),
    p95: rounded(percentileOf(perFrame, 0.95)),
    max: rounded(Math.max(...perFrame, 0)),
    total: rounded(perFrame.reduce((sum, ms) => sum + ms, 0)),
    busyFrames: perFrame.filter((ms) => ms > 0).length,
  }
}

/**
 * Trace-derived main-thread ms per frame. The task events cover scripting,
 * style and layout, and nested events merge so one task counts once.
 */
export function summarizeMainThread(events, frames, anchor) {
  return summarizeWork(events, frames, anchor, MAIN_THREAD_EVENTS)
}

/**
 * Trace-derived layout ms per frame. A playing video should show none.
 */
export function summarizeLayout(events, frames, anchor) {
  return summarizeWork(events, frames, anchor, LAYOUT_EVENT_SET)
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
 * Null when the sample passes. Drops block outside CI and report inside CI.
 * Long tasks and main-thread p95 block everywhere.
 */
export function frameFailure(params) {
  const {
    frames,
    vsync,
    longTasks = [],
    mainThread = null,
    isCi = Boolean(process.env.CI),
  } = params
  const stats = summarizeFrames(frames, vsync)

  if (stats.count === 0) {
    return 'The frame sampler collected no frames'
  }

  if (!(vsync > 0)) {
    return `The idle vsync interval is ${String(stats.vsync)} ms`
  }

  const slow = longTaskMsOf(longTasks).filter((ms) => {
    return ms > LONG_TASK_MS
  })

  if (slow.length > 0) {
    return `The run recorded ${String(slow.length)} long task(s) over ${String(LONG_TASK_MS)} ms, worst ${String(Math.max(...slow))} ms`
  }

  if (mainThread !== null && mainThread.p95 > MAIN_THREAD_P95_MS) {
    return `The main thread spent p95 ${String(mainThread.p95)} ms per frame, over ${String(MAIN_THREAD_P95_MS)} ms`
  }

  if (!isCi && stats.droppedRatio > DROPPED_RATIO_MAX) {
    return `The run dropped ${String(stats.dropped)} of ${String(stats.count)} frames over ${String(stats.dropMs)} ms (vsync ${String(stats.vsync)} ms, p95 ${String(stats.p95)} ms)`
  }

  return null
}

/**
 * One report line: vsync, percentiles, dropped count, long tasks and main thread.
 */
export function formatFrameReport(label, params) {
  const { frames, vsync, longTasks = [], mainThread = null } = params
  const stats = summarizeFrames(frames, vsync)
  const tasks = longTaskMsOf(longTasks)
  const dropGate = process.env.CI ? 'report' : 'block'
  const mainThreadText =
    mainThread === null
      ? 'mainThreadP95=n/a'
      : `mainThreadP95=${String(mainThread.p95)}ms mainThreadMax=${String(mainThread.max)}ms`

  return `${label}: vsync=${String(stats.vsync)}ms drop=${String(stats.dropMs)}ms p50=${String(stats.p50)}ms p95=${String(stats.p95)}ms max=${String(stats.max)}ms dropped=${String(stats.dropped)}/${String(stats.count)} dropGate=${dropGate} longTasks=${String(tasks.length)} worstLongTask=${String(tasks.length > 0 ? Math.max(...tasks) : 0)}ms ${mainThreadText}`
}
