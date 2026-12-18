const loggedUnknownKeys = new Set<string>()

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
