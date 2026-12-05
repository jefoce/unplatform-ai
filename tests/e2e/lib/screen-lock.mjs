let queue = Promise.resolve()

/**
 * Runs one foreground screenshot at a time.
 * A shared browser has one front page, so two shards must not bringToFront at once.
 */
export function withScreenLock(run) {
  const runAfter = queue.then(run, run)

  queue = runAfter.then(
    () => undefined,
    () => undefined,
  )

  return runAfter
}
