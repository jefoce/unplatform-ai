import 'server-only'

import { isNil } from 'lodash-es'

import { TOOL_LOCAL_PARALLEL } from '@/core/constants'

import { createLimiter } from '../sync/limiter'
import { withToolBackgroundPriority } from '../system/tool-priority'
import { setActiveLabel, syncWaiting } from './tool-waiting'

/**
 * One slot shared by every local tool run and preview.
 */
export const limiter = createLimiter('toolLocal', TOOL_LOCAL_PARALLEL)

/**
 * Runs model work on the one local tool queue, so a preview never
 * competes with a queued tool.
 */
export function runLocalToolTask<T>(task: () => Promise<T>, label: string): Promise<T> {
  return limiter.run(() => {
    return withToolBackgroundPriority(async () => {
      setActiveLabel(label)
      await syncWaiting()

      try {
        return await task()
      } finally {
        setActiveLabel(null)
        await syncWaiting()
      }
    })
  })
}

interface LocalPreviewParams<T> {
  label: string
  signal: AbortSignal | undefined
  task: () => Promise<T>
}

/**
 * Runs one tool preview on the local queue, so it waits for a running job.
 * A preview cancelled before its turn never reaches the shared engine child.
 */
export function runLocalToolPreview<T>(params: LocalPreviewParams<T>): Promise<T> {
  const { label, signal, task } = params

  if (!isNil(signal) && signal.aborted) {
    return Promise.reject(signal.reason)
  }

  return runLocalToolTask(() => {
    if (!isNil(signal)) {
      signal.throwIfAborted()
    }

    return task()
  }, label)
}
