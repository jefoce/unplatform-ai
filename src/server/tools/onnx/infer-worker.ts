import 'server-only'

import { isNil } from 'lodash-es'

import type { EngineWorker } from './engine-process'

interface CreateInferWorkerParams {
  spawn: () => EngineWorker | Promise<EngineWorker>
  getCurrent: () => EngineWorker | null
  onAttach: (worker: EngineWorker) => void
}

/**
 * Returns the attached engine worker or starts one exactly once.
 * A synchronous spawn attaches before returning so callers can post at once.
 */
export function createInferWorker(
  params: CreateInferWorkerParams,
): () => EngineWorker | Promise<EngineWorker> {
  const { spawn, getCurrent, onAttach } = params
  let starting: Promise<EngineWorker> | null = null

  function start(worker: EngineWorker): EngineWorker {
    onAttach(worker)

    return worker
  }

  return function ensureWorker(): EngineWorker | Promise<EngineWorker> {
    const current = getCurrent()

    if (!isNil(current)) {
      return current
    }

    if (!isNil(starting)) {
      return starting
    }

    const spawned = spawn()

    if (!(spawned instanceof Promise)) {
      return start(spawned)
    }

    const task = spawned.then(start)

    starting = task

    const clear = (): void => {
      if (starting === task) {
        starting = null
      }
    }

    void task.then(clear, clear)

    return task
  }
}
