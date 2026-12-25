import 'server-only'

import { isFunction, isNil } from 'lodash-es'

import { globalState } from '../global-state'

interface Waiter {
  admit: () => void
}

interface LimiterState {
  active: number
  waiting: Waiter[]
}

export interface Limiter {
  // A task aborted while it waits rejects and never runs. A started task is left alone.
  run<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T>
}

/**
 * Runs at most `max` tasks at once, first come first served.
 * A function `max` is read on every admission, so a lowered limit drains before new work starts.
 */
export function createLimiter(key: string, max: number | (() => number)): Limiter {
  const state = globalState<LimiterState>(key, () => {
    return { active: 0, waiting: [] }
  })

  function limit(): number {
    if (isFunction(max)) {
      return max()
    }

    return max
  }

  function drain(): void {
    while (state.active < limit()) {
      const next = state.waiting.shift()

      if (isNil(next)) {
        return
      }

      state.active += 1
      next.admit()
    }
  }

  function acquire(signal?: AbortSignal): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const handleAbort = (): void => {
        state.waiting = state.waiting.filter((item) => {
          return item !== waiter
        })

        reject(new Error('Cancelled before it started', { cause: signal?.reason }))
      }

      const waiter: Waiter = {
        admit: () => {
          signal?.removeEventListener('abort', handleAbort)
          resolve()
        },
      }

      if (signal?.aborted === true) {
        handleAbort()

        return
      }

      signal?.addEventListener('abort', handleAbort, { once: true })
      state.waiting.push(waiter)
      drain()
    })
  }

  async function run<T>(task: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    await acquire(signal)

    try {
      // The abort can land between the admission and this line.
      if (signal?.aborted === true) {
        throw new Error('Cancelled before it started', { cause: signal.reason })
      }

      return await task()
    } finally {
      state.active -= 1
      drain()
    }
  }

  return { run }
}
