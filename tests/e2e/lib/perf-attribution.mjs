import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { LONG_TASK_MS } from '../perf-limits.mjs'
import { mainThreadOf } from './perf-vsync.mjs'

const SCRIPT_EVENTS = new Set(['FunctionCall', 'EvaluateScript'])
const RUN_TASK_EVENTS = new Set(['RunTask', 'ThreadControllerImpl::RunTask'])
const STEP_MARK_PREFIX = 'step:'
const STEP_MARK_CATEGORY = 'blink.user_timing'
const ATTRIBUTION_LIMIT = 3

/**
 * Records a user timing mark during the trace so a long task can name the step
 * the case was in.
 */
export async function markStep(driver, name) {
  const label = JSON.stringify(`${STEP_MARK_PREFIX}${name}`)

  await driver.evaluate(`performance.mark(${label})`)
}

function onThread(event, thread) {
  return event.pid === thread.pid && event.tid === thread.tid
}

function isTimed(event) {
  return event.ph === 'X' && typeof event.dur === 'number' && event.dur > 0
}

function dataOf(event) {
  const data = event.args?.data ?? event.args

  return typeof data === 'object' && data !== null ? data : {}
}

function frameOf(event) {
  const data = dataOf(event)
  const functionName = typeof data.functionName === 'string' ? data.functionName : ''
  const url = typeof data.url === 'string' ? data.url : ''
  const line = Number.isFinite(data.lineNumber) ? data.lineNumber + 1 : null

  return {
    name: functionName === '' ? event.name : functionName,
    where: url === '' ? '' : `${url}${line === null ? '' : `:${String(line)}`}`,
  }
}

function frameText(event) {
  const { name, where } = frameOf(event)

  return where === '' ? name : `${name} ${where}`
}

function marksOf(events, thread) {
  return events
    .filter((event) => {
      const isUserMark =
        String(event.cat).includes(STEP_MARK_CATEGORY) && event.name.startsWith(STEP_MARK_PREFIX)

      return isUserMark && onThread(event, thread)
    })
    .sort((left, right) => {
      return left.ts - right.ts
    })
}

function stepBefore(marks, ts) {
  let step = 'none'

  for (const mark of marks) {
    if (mark.ts > ts) {
      break
    }

    step = mark.name.slice(STEP_MARK_PREFIX.length)
  }

  return step
}

function contained(event, window) {
  return event.ts >= window.ts && event.ts + event.dur <= window.ts + window.dur
}

function scriptEventsIn(events, thread, window) {
  return events.filter((event) => {
    return isTimed(event) && onThread(event, thread) && contained(event, window)
  })
}

function largestFrameOf(frames) {
  let best = null

  for (const frame of frames) {
    if (best === null || frame.dur > best.dur) {
      best = frame
    }
  }

  return best
}

function longTaskLines(events, thread, thresholdMs) {
  const marks = marksOf(events, thread)
  const tasks = events
    .filter((event) => {
      return isTimed(event) && onThread(event, thread) && RUN_TASK_EVENTS.has(event.name)
    })
    .filter((event) => {
      return event.dur > thresholdMs * 1000
    })
    .sort((left, right) => {
      return right.dur - left.dur
    })
    .slice(0, ATTRIBUTION_LIMIT)

  return tasks.map((task) => {
    const frames = scriptEventsIn(events, thread, task).filter((event) => {
      return SCRIPT_EVENTS.has(event.name)
    })
    const frame = largestFrameOf(frames)
    const ms = Math.round(task.dur / 1000)
    const at = (task.ts / 1000).toFixed(1)
    const where = frame === null ? 'none' : frameText(frame)

    return `# long task ${String(ms)}ms at ${at}ms step=${stepBefore(marks, task.ts)} frame=${where}`
  })
}

function mergedMs(intervals) {
  const sorted = [...intervals].sort((left, right) => {
    return left.start - right.start
  })
  let total = 0
  let end = -Infinity

  for (const interval of sorted) {
    const start = Math.max(interval.start, end)
    const stop = Math.max(start, interval.stop)

    if (stop > start) {
      total += stop - start
    }

    end = Math.max(end, interval.stop)
  }

  return total
}

function selfMsOf(event, others) {
  const nested = others
    .filter((other) => {
      return other !== event && contained(other, event)
    })
    .map((other) => {
      return { start: other.ts, stop: other.ts + other.dur }
    })

  return (event.dur - mergedMs(nested)) / 1000
}

function scriptLines(events, thread) {
  const scripts = events.filter((event) => {
    return isTimed(event) && onThread(event, thread) && SCRIPT_EVENTS.has(event.name)
  })
  const byFrame = new Map()

  for (const event of scripts) {
    const key = frameText(event)
    const self = selfMsOf(event, scripts)
    byFrame.set(key, (byFrame.get(key) ?? 0) + self)
  }

  return [...byFrame.entries()]
    .sort((left, right) => {
      return right[1] - left[1]
    })
    .slice(0, ATTRIBUTION_LIMIT)
    .map(([key, ms]) => {
      return `# script self ${key} ${ms.toFixed(1)}ms`
    })
}

/**
 * The top three long tasks with the nested JS frame and the case step each ran
 * in. Empty when the trace has no task over the threshold.
 */
export function attributeLongTasks(events, thresholdMs = LONG_TASK_MS) {
  const thread = mainThreadOf(events)

  if (thread === null) {
    return ''
  }

  return longTaskLines(events, thread, thresholdMs).join('\n')
}

/**
 * The top three functions by self time on the renderer main thread. Empty when
 * the trace has no script frame.
 */
export function topScriptFunctions(events) {
  const thread = mainThreadOf(events)

  if (thread === null) {
    return ''
  }

  return scriptLines(events, thread).join('\n')
}

/**
 * Attribution text for a frame failure: the long tasks or the script hotspots.
 * Null or another failure returns an empty string.
 */
export function explainFrameFailure(events, failure) {
  if (typeof failure !== 'string') {
    return ''
  }

  if (failure.includes('long task')) {
    return attributeLongTasks(events)
  }

  if (failure.includes('ms/s of script')) {
    return topScriptFunctions(events)
  }

  return ''
}

/**
 * Writes the trace under the e2e temp dir so CI uploads it with the artifacts.
 */
export async function saveTrace(name, events) {
  const base = process.env.E2E_TMPDIR?.trim()
  const dir = path.join(base === undefined || base === '' ? os.tmpdir() : base, 'e2e-traces')
  const slug = name.replace(/[^a-z0-9-]+/gi, '-')
  const file = path.join(dir, `${slug}-${randomUUID()}.json`)

  await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(file, JSON.stringify({ traceEvents: events }))

  return file
}
