import 'server-only'

import { isString } from 'lodash-es'

const LOG_METHODS = ['log', 'info', 'warn', 'error', 'debug'] as const
const TIMESTAMP_PREFIX = /^\[\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/

let isInstalled = false

function hasTimestamp(value: unknown): boolean {
  return isString(value) && TIMESTAMP_PREFIX.test(value)
}

/**
 * Prefixes every console line with an ISO timestamp once per process.
 * Lines that already carry one are left unchanged.
 */
export function installLogTimestamps(): void {
  if (isInstalled) {
    return
  }

  isInstalled = true

  for (const method of LOG_METHODS) {
    const original = console[method].bind(console)

    console[method] = (...args: unknown[]) => {
      if (hasTimestamp(args[0])) {
        original(...args)

        return
      }

      original(`[${new Date().toISOString()}]`, ...args)
    }
  }
}
