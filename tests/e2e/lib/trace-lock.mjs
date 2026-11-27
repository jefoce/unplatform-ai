let queue = Promise.resolve()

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
