const loggedUnknownKeys = new Set<string>()

const loggedMissingLines = new Set<string>()

/**
 * Logs each unknown provider price key once for the whole process.
 */
export function warnUnknownKey(key: string): void {
  if (loggedUnknownKeys.has(key)) {
    return
  }

  loggedUnknownKeys.add(key)

  // eslint-disable-next-line no-console -- The pricing contract requires one log per unknown provider key.
  console.warn(`[pricing] unknown price key: ${key}`)
}

/**
 * Logs each unmatched pricing context once for the whole process.
 */
export function warnMissingPriceLine(key: string): void {
  if (loggedMissingLines.has(key)) {
    return
  }

  loggedMissingLines.add(key)

  // eslint-disable-next-line no-console -- One log names the missing billing line and its context.
  console.warn(`[pricing] missing price line: ${key}`)
}
