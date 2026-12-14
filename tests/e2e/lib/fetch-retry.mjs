const RETRY_CODES = new Set(['ECONNRESET', 'UND_ERR_SOCKET'])
const IDEMPOTENT_METHODS = new Set(['GET', 'HEAD'])
const CAUSE_DEPTH = 4

function errorCodeOf(error) {
  let cause = error
  let depth = 0

  while (cause instanceof Error && depth < CAUSE_DEPTH) {
    if (typeof cause.code === 'string') {
      return cause.code
    }

    cause = cause.cause
    depth += 1
  }

  return undefined
}

function isRetryableRead(error, method) {
  if (!IDEMPOTENT_METHODS.has(method)) {
    return false
  }

  const code = errorCodeOf(error)

  return code !== undefined && RETRY_CODES.has(code)
}

/**
 * Sends a request through fetch and retries an idempotent GET once when the
 * keep-alive socket closed under it, as the server closes an idle connection.
 * A POST or DELETE is never replayed, so it throws the cause as is.
 */
export async function fetchRetry(params) {
  const { url, init = {}, fetchFn = fetch } = params
  const method = (init.method ?? 'GET').toUpperCase()

  try {
    return await fetchFn(url, init)
  } catch (error) {
    if (!isRetryableRead(error, method)) {
      throw error
    }

    console.warn(`[e2e] ${method} ${url} retried after ${String(errorCodeOf(error))}`)

    return await fetchFn(url, init)
  }
}
