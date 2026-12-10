const EXTENSION_PREFIXES = ['chrome-extension://', 'extension://']

/**
 * Targets that belong to a browser extension, not the app.
 */
export function extensionTargets(targets) {
  return targets.filter((target) => {
    const url = typeof target?.url === 'string' ? target.url : ''

    return EXTENSION_PREFIXES.some((prefix) => {
      return url.startsWith(prefix)
    })
  })
}

/**
 * Fails with the target types and URLs when the browser started with an
 * extension. A pinned Chrome can load component extensions on its own.
 */
export function assertNoExtensionTargets(targets) {
  const found = extensionTargets(targets)

  if (found.length === 0) {
    return
  }

  const list = found
    .map((target) => {
      return `${String(target.type)}:${String(target.url)}`
    })
    .join(', ')

  throw new Error(`Extension targets at browser start: ${list}`)
}
