import 'server-only'

import { isNil } from 'lodash-es'

import type { EngineWorker } from './engine-process'

const WORKER_CLOSE_MS = 10_000

/**
 * A pooled engine with the state the lifecycle needs.
 */
export interface PooledWorker {
  modelId: string
  worker: EngineWorker
  holders: number
  exited: boolean
  idleTimer: NodeJS.Timeout | null
}

export function clearIdle(entry: PooledWorker): void {
  if (!isNil(entry.idleTimer)) {
    clearTimeout(entry.idleTimer)
    entry.idleTimer = null
  }
}

/**
 * Asks the worker to release its sessions, then waits for the thread to exit.
 * A worker that ignores the close message is terminated after the timeout.
 */
async function closeWorker(entry: PooledWorker): Promise<void> {
  if (entry.exited) {
    return
  }

  const exited = new Promise<void>((resolve) => {
    entry.worker.onceExit(() => {
      resolve()
    })
  })

  try {
    entry.worker.postMessage({ type: 'close' })
  } catch {
    await entry.worker.terminate()
    await exited

    return
  }

  const timer = setTimeout(() => {
    void entry.worker.terminate()
  }, WORKER_CLOSE_MS)

  timer.unref()

  await exited
  clearTimeout(timer)
}

/**
 * Removes an idle model and waits for its worker to exit.
 */
export async function evict<TEntry extends PooledWorker>(
  entry: TEntry,
  loaded: Map<string, TEntry>,
): Promise<void> {
  if (entry.holders > 0) {
    return
  }

  clearIdle(entry)
  loaded.delete(entry.modelId)

  await closeWorker(entry)
}
