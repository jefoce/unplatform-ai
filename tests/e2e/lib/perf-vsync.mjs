import {
  BUSY_GAP_MS,
  CI_LIMITS,
  DROP_FACTOR,
  DROPPED_RATIO_MAX,
  LONG_TASK_MS,
  MAIN_THREAD_P95_MS,
  TRACE_WAIT_MS,
} from '../perf-limits.mjs'

const TRACE_CATEGORIES =
  'devtools.timeline,blink.user_timing,toplevel,disabled-by-default-devtools.timeline'

const SCRIPTING_EVENTS = [
  'RunTask',
  'ThreadControllerImpl::RunTask',
  'EventDispatch',
  'FunctionCall',
  'TimerFire',
  'EvaluateScript',
  'XHRLoad',
  'RunMicrotasks',
]
const STYLE_EVENTS = ['UpdateLayoutTree']
const LAYOUT_EVENTS = ['Layout']
const MAIN_THREAD_EVENTS = new Set([...SCRIPTING_EVENTS, ...STYLE_EVENTS, ...LAYOUT_EVENTS])
const LAYOUT_EVENT_SET = new Set(LAYOUT_EVENTS)
const FRAME_MARKERS = ['FireAnimationFrame', 'AnimationFrame::Render', 'AnimationFrame']
const COMPOSITOR_FRAME_EVENTS = [
  'BeginFrame',
  'Scheduler::BeginFrame',
  'DisplayScheduler::BeginFrame',
  'ExternalBeginFrameSource::OnBeginFrame',
]

function delay(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/**
 * Test-only busy ms per sampler tick, to prove the frame checks fail a
 * regression. A 40 ms spike stays under the 50 ms long-task line, so only the
 * main-thread p95 catches it. Unset means no injection.
 */
function envBusyMs() {
  const raw = process.env.E2E_PERF_BUSY_MS

  if (raw === undefined) {
    return 0
  }

  const value = Number(raw)

  return Number.isFinite(value) && value > 0 ? value : 0
}

/**
 * CPU rate for the perf gates. Only an explicit E2E_CPU_THROTTLE slows the
 * run: the CI runner is already the slow machine.
 */
export function perfThrottleRate() {
  const raw = process.env.E2E_CPU_THROTTLE?.trim()

  if (raw === undefined || raw === '') {
    return 1
  }

  const value = Number(raw)

  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`Bad E2E_CPU_THROTTLE: ${raw}`)
  }

  return value
}

/**
 * Runs a perf case at its calibrated CPU rate, then restores the rate.
 */
export function withPerfThrottle(run) {
  return async (context) => {
    await context.driver.setCpuThrottling(perfThrottleRate())

    let result
    let failure = null

    try {
      result = await run(context)
    } catch (error) {
      failure = error
    }

    if (failure !== null) {
      // Keep the case failure when the session vanished before the restore.
      await context.driver.setCpuThrottling(1).catch(() => undefined)

      throw failure
    }

    await context.driver.setCpuThrottling(1)

    return result
  }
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
 * Starts a browser-wide trace. Frame boundaries come from the trace itself.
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
    categories: TRACE_CATEGORIES,
    transferMode: 'ReportEvents',
  })

  return { events, complete, offData, offComplete }
}

/**
 * Stops the trace and returns its events.
 */
export async function stopTrace(driver, handle) {
  await driver.send('Tracing.end')
  const isComplete = await Promise.race([
    handle.complete.then(() => {
      return true
    }),
    delay(TRACE_WAIT_MS).then(() => {
      return false
    }),
  ])
  handle.offData()
  handle.offComplete()

  if (!isComplete) {
    throw new Error('The trace did not complete within TRACE_WAIT_MS')
  }

  return { events: handle.events }
}

/**
 * Main-thread paint events during the trace. A playing video on its own
 * compositor layer should leave this near zero.
 */
export function countPaints(events) {
  const thread = mainThreadOf(events)

  return events.filter((event) => {
    const isPaint = event.name === 'Paint' || event.name === 'PrePaint'
    const isPageThread = thread === null || (event.pid === thread.pid && event.tid === thread.tid)

    return isPaint && isPageThread
  }).length
}

/**
 * Records rAF deltas and long tasks until `stopFrameSampler`.
 * When `E2E_PERF_BUSY_MS` is set, spins that many ms per tick in every case.
 * Returns the page and node clocks so a case can bucket frames by phase.
 */
export async function startFrameSampler(driver) {
  return driver.evaluate(`(() => {
    const perf = {
      frames: [],
      longTasks: [],
      startedAt: performance.now(),
      last: null,
      running: true,
      handle: 0,
      busyHandle: 0,
      observer: null,
    }
    const tick = (now) => {
      if (!perf.running) {
        return
      }
      // A callback installed mid-frame can carry a frame time before startedAt.
      // Baseline on the first frame that started after the sampler was installed.
      if (perf.last === null) {
        if (now >= perf.startedAt) {
          perf.last = now
        }
      } else {
        perf.frames.push({ at: now, ms: now - perf.last })
        perf.last = now
      }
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
    const busy = ${String(envBusyMs())}
    if (busy > 0) {
      const spin = () => {
        if (!perf.running) {
          return
        }
        const until = performance.now() + busy
        while (performance.now() < until) {}
        perf.busyHandle = setTimeout(spin, ${String(BUSY_GAP_MS)})
      }
      perf.busyHandle = setTimeout(spin, 0)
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
    if (perf.busyHandle !== 0) {
      clearTimeout(perf.busyHandle)
    }
    if (perf.observer !== null) {
      perf.observer.disconnect()
    }
    return { frames: perf.frames, longTasks: perf.longTasks }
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

/**
 * Long Tasks reports wall time, so a CPU throttle multiplies every task by its
 * rate. Dividing back gives the real CPU time the 50 ms budget measures.
 */
function cpuLongTaskMsOf(longTasks) {
  const rate = perfThrottleRate()

  return longTaskMsOf(longTasks).map((ms) => {
    return ms / rate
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

function overlapLength(intervals, start, end) {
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

function busiestThreadOf(events, matches) {
  const counts = new Map()

  for (const event of events) {
    if (!matches(event)) {
      continue
    }

    const key = `${String(event.pid)}:${String(event.tid)}`
    const entry = counts.get(key) ?? { pid: event.pid, tid: event.tid, count: 0 }

    entry.count += 1
    counts.set(key, entry)
  }

  let best = null

  for (const entry of counts.values()) {
    if (best === null || entry.count > best.count) {
      best = entry
    }
  }

  return best === null ? null : { pid: best.pid, tid: best.tid }
}

/**
 * The renderer main thread: the one that fires animation frames. Falls back to
 * the busiest RunTask thread when a trace has no frame event.
 */
export function mainThreadOf(events) {
  return (
    busiestThreadOf(events, (event) => {
      return event.name === 'FireAnimationFrame' && event.ph === 'X'
    }) ??
    busiestThreadOf(events, (event) => {
      return event.name === 'AnimationFrame::Render' && event.ph === 'b'
    }) ??
    busiestThreadOf(events, (event) => {
      const isTask = event.name === 'RunTask' || event.name === 'ThreadControllerImpl::RunTask'

      return isTask && event.ph === 'X'
    })
  )
}

function timestampsOf(events) {
  const seen = new Set()

  return events
    .map((event) => {
      return event.ts
    })
    .filter((ts) => {
      if (seen.has(ts)) {
        return false
      }

      seen.add(ts)

      return true
    })
    .sort((left, right) => {
      return left - right
    })
}

function frameStartsOf(events, thread) {
  const onThread = (event) => {
    return event.pid === thread.pid && event.tid === thread.tid
  }

  for (const name of FRAME_MARKERS) {
    const starts = timestampsOf(
      events.filter((event) => {
        const isMarker = event.name === name && (event.ph === 'X' || event.ph === 'b')

        return isMarker && onThread(event)
      }),
    )

    if (starts.length >= 2) {
      return starts
    }
  }

  // Compositor begin frames are per display refresh, independent of the renderer.
  const compositor = events.filter((event) => {
    const isFrame = COMPOSITOR_FRAME_EVENTS.includes(event.name)

    return isFrame && (event.ph === 'X' || event.ph === 'I')
  })
  const starts = timestampsOf(compositor)

  return starts.length >= 2 ? starts : []
}

/**
 * Per-frame time for the named trace events, in milliseconds. Frame boundaries
 * come from the trace and nested events merge so one task counts once.
 */
function summarizeWork(events, names) {
  const thread = mainThreadOf(events)

  if (thread === null) {
    return null
  }

  const frames = frameStartsOf(events, thread)

  if (frames.length < 2) {
    return null
  }

  const intervals = []
  let matched = 0

  for (const event of events) {
    if (event.pid !== thread.pid || event.tid !== thread.tid) {
      continue
    }

    if (event.ph !== 'X' || typeof event.dur !== 'number' || event.dur <= 0) {
      continue
    }

    if (!names.has(event.name)) {
      continue
    }

    intervals.push({ start: event.ts, end: event.ts + event.dur })
    matched += 1
  }

  const merged = mergeIntervals(intervals)
  const perFrame = []

  for (let index = 0; index < frames.length - 1; index += 1) {
    perFrame.push(overlapLength(merged, frames[index], frames[index + 1]) / 1000)
  }

  return {
    count: perFrame.length,
    events: matched,
    p50: rounded(percentileOf(perFrame, 0.5)),
    p95: rounded(percentileOf(perFrame, 0.95)),
    max: rounded(Math.max(...perFrame, 0)),
    total: rounded(perFrame.reduce((sum, ms) => sum + ms, 0)),
    busyFrames: perFrame.filter((ms) => ms > 0).length,
  }
}

/**
 * Trace-derived main-thread ms per frame. Scripting, style and layout merge so
 * one task counts once.
 */
export function summarizeMainThread(events) {
  return summarizeWork(events, MAIN_THREAD_EVENTS)
}

/**
 * Trace-derived layout ms per frame. A playing video should show none.
 */
export function summarizeLayout(events) {
  return summarizeWork(events, LAYOUT_EVENT_SET)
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

export function mainThreadLimitOf(caseKey, isCi) {
  const limit = (isCi ? CI_LIMITS.mainThreadP95[caseKey] : undefined) ?? MAIN_THREAD_P95_MS[caseKey]

  if (limit === undefined) {
    throw new Error(`No main-thread p95 limit for perf case ${String(caseKey)}`)
  }

  return limit
}

/**
 * Null when the sample passes. Drops block only on unthrottled local runs and
 * report in CI or under a CPU throttle. Long tasks and the per-case
 * main-thread p95 block everywhere.
 */
export function frameFailure(params) {
  const {
    frames,
    vsync,
    longTasks = [],
    mainThread = null,
    caseKey = null,
    isCi = Boolean(process.env.CI),
  } = params
  const stats = summarizeFrames(frames, vsync)

  if (stats.count === 0) {
    return 'The frame sampler collected no frames'
  }

  if (!(vsync > 0)) {
    return `The idle vsync interval is ${String(stats.vsync)} ms`
  }

  const slow = cpuLongTaskMsOf(longTasks).filter((ms) => {
    return ms > LONG_TASK_MS
  })

  if (slow.length > 0) {
    return `The run recorded ${String(slow.length)} long task(s) over ${String(LONG_TASK_MS)} ms, worst ${String(Math.round(Math.max(...slow)))} ms`
  }

  if (mainThread !== null) {
    const limit = mainThreadLimitOf(caseKey, isCi)

    if (mainThread.p95 > limit) {
      return `The main thread spent p95 ${String(mainThread.p95)} ms per frame, over ${String(limit)} ms`
    }
  }

  if (!isCi && perfThrottleRate() <= 1 && stats.droppedRatio > DROPPED_RATIO_MAX) {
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
  const tasks = cpuLongTaskMsOf(longTasks)
  const dropGate = process.env.CI || perfThrottleRate() > 1 ? 'report' : 'block'
  const mainThreadText =
    mainThread === null
      ? 'mainThreadP95=n/a'
      : `mainThreadP95=${String(mainThread.p95)}ms mainThreadMax=${String(mainThread.max)}ms`

  return `${label}: vsync=${String(stats.vsync)}ms drop=${String(stats.dropMs)}ms p50=${String(stats.p50)}ms p95=${String(stats.p95)}ms max=${String(stats.max)}ms dropped=${String(stats.dropped)}/${String(stats.count)} dropGate=${dropGate} longTasks=${String(tasks.length)} worstLongTask=${String(tasks.length > 0 ? Math.round(Math.max(...tasks)) : 0)}ms ${mainThreadText}`
}
