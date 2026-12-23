import 'server-only'

import { isNil } from 'lodash-es'

interface WaitDone<T> {
  isDone: true
  value: T
}

interface WaitExpired {
  isDone: false
}

export type WaitOutcome<T> = WaitDone<T> | WaitExpired

type TimeoutId = ReturnType<typeof setTimeout>

/**
 * Resolves with done when the promise fulfills before the deadline, else expired.
 * A late fulfillment is ignored.
 */
export function waitWithin<T>(promise: Promise<T>, deadline: number): Promise<WaitOutcome<T>> {
  const remainingMs = deadline - Date.now()

  if (remainingMs <= 0) {
    return Promise.resolve({ isDone: false })
  }

  let timer: TimeoutId | undefined

  const timedOut = new Promise<WaitOutcome<T>>((resolve) => {
    timer = setTimeout(() => {
      resolve({ isDone: false })
    }, remainingMs)
  })

  const completed = promise.then((value): WaitOutcome<T> => {
    return { isDone: true, value }
  })

  return Promise.race([completed, timedOut]).finally(() => {
    if (!isNil(timer)) {
      clearTimeout(timer)
    }
  })
}
