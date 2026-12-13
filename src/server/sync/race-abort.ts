import 'server-only'

import { isNil } from 'lodash-es'

/**
 * Settles with the task, or rejects as soon as the signal aborts.
 * The task keeps running, so another request can still use its result.
 */
export function raceAbort<T>(task: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (isNil(signal)) {
    return task
  }

  return new Promise<T>((resolve, reject) => {
    const handleAbort = (): void => {
      reject(signal.reason)
    }

    signal.addEventListener('abort', handleAbort, { once: true })

    if (signal.aborted) {
      reject(signal.reason)
    }

    // The task still settles after an abort, so always attach a handler.
    task.then(
      (value) => {
        signal.removeEventListener('abort', handleAbort)
        resolve(value)
      },
      (error: unknown) => {
        signal.removeEventListener('abort', handleAbort)
        reject(error)
      },
    )
  })
}
