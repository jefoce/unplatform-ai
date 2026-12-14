const CAUSE_DEPTH = 4

function formatCause(cause) {
  const message = cause.message
  const code = typeof cause.code === 'string' ? cause.code : undefined

  if (code === undefined || message.includes(code)) {
    return message
  }

  return `${message} (${code})`
}

/**
 * Describes a fetch failure with the request that produced it.
 * The original error stays the cause so a retry can inspect its code.
 */
export function requestError(params) {
  const { method, url, error } = params
  const base = error instanceof Error ? error.message : String(error)
  let cause = error instanceof Error ? error.cause : undefined
  let detail = ''
  let depth = 0

  while (cause instanceof Error && depth < CAUSE_DEPTH) {
    detail = formatCause(cause)
    cause = cause.cause
    depth += 1
  }

  const message = detail === '' ? base : `${base}: ${detail}`

  return new Error(`${method} ${url} failed: ${message}`, { cause: error })
}
