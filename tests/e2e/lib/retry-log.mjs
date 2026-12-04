/**
 * First stack frame of a caught error.
 * Empty string when there is none.
 */
function firstStackLine(error) {
  if (!(error instanceof Error) || typeof error.stack !== 'string') {
    return ''
  }

  const frame = error.stack.split('\n').find((line) => {
    return line.trim().startsWith('at ')
  })

  return frame === undefined ? '' : frame.trim()
}

/**
 * One log line that names the exact error and its first stack frame, so a
 * retry cannot hide a real failure.
 */
export function retryLogLine(name, error) {
  const message = error instanceof Error ? error.message : String(error)
  const frame = firstStackLine(error)

  if (frame === '') {
    return `# retry ${name} after a transient failure: ${message}`
  }

  return `# retry ${name} after a transient failure: ${message} (${frame})`
}

/**
 * Per-shard retry total for the end of a shard.
 * A retried case never leaves the run silent about its second attempt.
 */
export function retrySummaryLine(label, cases) {
  if (cases.length === 0) {
    return `# retries ${label} 0`
  }

  return `# retries ${label} ${String(cases.length)} (${cases.join(', ')})`
}
