let queue = Promise.resolve()

/**
 * Case files that trace the whole browser through CDP.
 * Tracing is browser wide, so these run alone and never inside a shard.
 */
export const TRACING_CASES = new Set([
  'tests/e2e/cases/idle-cpu.mjs',
  'tests/e2e/cases/perf-history-scroll.mjs',
  'tests/e2e/cases/perf-idle.mjs',
  'tests/e2e/cases/perf-tool-run-frames.mjs',
  'tests/e2e/cases/perf-waiting-frames.mjs',
  'tests/e2e/cases/pending-effect-budget.mjs',
])

/**
 * True when a case must run alone because it starts a browser-wide trace.
 * Cases may also opt in with their own `solo` flag.
 */
export function isTracingCase(entry) {
  return entry.solo === true || TRACING_CASES.has(entry.file)
}

/**
 * Runs one tracing window at a time.
 * CDP tracing is browser wide, so overlapping windows count each other's events.
 */
export function withTraceLock(run) {
  const runAfter = queue.then(run, run)

  queue = runAfter.then(
    () => undefined,
    () => undefined,
  )

  return runAfter
}
