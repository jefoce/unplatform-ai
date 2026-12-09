import 'server-only'

import { isNil } from 'lodash-es'

export const PROGRESS_MIN_INTERVAL_MS = 100

const PROGRESS_RETENTION_MS = 60_000

export interface ProgressThrottle {
  shouldWrite: (id: string, now: number) => boolean
  forget: (id: string) => void
  size: () => number
}

/**
 * Leading-edge throttle for tool progress writes.
 * Keeps at most one write per record in each interval.
 */
export function createProgressThrottle(
  minIntervalMs = PROGRESS_MIN_INTERVAL_MS,
  retentionMs = PROGRESS_RETENTION_MS,
): ProgressThrottle {
  const lastWrite = new Map<string, number>()

  function prune(now: number): void {
    for (const [id, previous] of lastWrite) {
      if (now - previous >= retentionMs) {
        lastWrite.delete(id)
      }
    }
  }

  return {
    shouldWrite: (id, now) => {
      prune(now)

      const previous = lastWrite.get(id)

      if (!isNil(previous) && now - previous < minIntervalMs) {
        return false
      }

      lastWrite.set(id, now)

      return true
    },
    forget: (id) => {
      lastWrite.delete(id)
    },
    size: () => {
      return lastWrite.size
    },
  }
}
