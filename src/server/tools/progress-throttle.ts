import 'server-only'

import { isNil } from 'lodash-es'

export const PROGRESS_MIN_INTERVAL_MS = 100

export interface ProgressThrottle {
  shouldWrite: (id: string, now: number) => boolean
  forget: (id: string) => void
}

/**
 * Leading-edge throttle for tool progress writes.
 * Keeps at most one write per record in each interval.
 */
export function createProgressThrottle(minIntervalMs = PROGRESS_MIN_INTERVAL_MS): ProgressThrottle {
  const lastWrite = new Map<string, number>()

  return {
    shouldWrite: (id, now) => {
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
  }
}
