import 'server-only'

import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import path from 'node:path'
import { createInterface } from 'node:readline'

import { clamp, isNil } from 'lodash-es'

import { budgetOf } from '@/core/mlx/memory-view'

import { globalState } from '../global-state'
import { MLX_BIN_DIR, mlxEngineDir } from './engine'
import { createWorkerTempDir, removeWorkerTempDir } from './job-files'
import {
  acceptedMemoryOf,
  assertMemory,
  fitToMemory,
  memoryForRun,
  memoryViewOf,
  type MlxRun,
  outOfMemoryError,
  runShapeOf,
  watchMemoryPressure,
} from './memory-guard'
import { generateMessageOf, loadMessageOf, type MlxRunRequest } from './run-message'
import { stayAwake } from './stay-awake'
import { parseMessage, type WorkerMessage } from './worker-messages'

const IDLE_MS = 5 * 60 * 1000
const STDERR_TAIL_CHARS = 2000

type IdleTimer = ReturnType<typeof setTimeout>

interface Waiter {
  onMessage: (message: WorkerMessage) => void
  onExit: (error: Error) => void
}

interface Worker {
  modelId: string

  /** Everything that was loaded: model, precision and LoRAs. */
  loadKey: string

  /** Weights that stay loaded between runs. */
  residentBytes: number
  child: ChildProcessWithoutNullStreams
  waiter: Waiter | null
  stderr: string
}

interface WorkerSlot {
  worker: Worker | null
  idle: IdleTimer | null
}

/** One process and one model at a time. The caller queues the runs. */
const slot = globalState<WorkerSlot>('mlxWorker', () => {
  return { worker: null, idle: null }
})

export interface RunMlxParams extends MlxRunRequest {
  signal: AbortSignal
  onProgress: (percent: number) => void
}

export async function runMlx(request: RunMlxParams): Promise<void> {
  const { signal, onProgress } = request

  signal.throwIfAborted()

  const room = await memoryForRun(loadedModelBytes())
  const params = fitToMemory(request, budgetOf(room))

  // Someone who accepted swap keeps the run, also under pressure. Stop is on the card.
  const shown = acceptedMemoryOf(params)
  const canSwap = shown?.hasSwap === true

  if (isNil(shown)) {
    assertMemory(memoryViewOf(params, room))
  }

  // A stop can arrive while the memory is read.
  signal.throwIfAborted()
  // Only now, so a run that is refused leaves the loaded model its end.
  clearIdle()

  const allowSleep = stayAwake()
  let isOutOfMemory = false

  // Ending the process stops the run at once and gives all memory back.
  signal.addEventListener('abort', stopMlxWorker, { once: true })

  const stopWatching = watchMemoryPressure(() => {
    if (canSwap) {
      return
    }

    isOutOfMemory = true
    stopMlxWorker()
  })

  try {
    const worker = await workerFor(params)

    await askWorker(worker, {
      message: generateMessageOf(params),
      isDone: (message) => {
        return message.type === 'done'
      },
      onProgress,
    })
  } catch (error) {
    if (isOutOfMemory) {
      throw outOfMemoryError()
    }

    throw error
  } finally {
    stopWatching()
    allowSleep()
    signal.removeEventListener('abort', stopMlxWorker)
    startIdle()
  }
}

/** Weights the loaded model holds. The next run reuses them or gets them back. */
export function loadedModelBytes(): number {
  return slot.worker?.residentBytes ?? 0
}

export function stopMlxWorker(): void {
  clearIdle()
  slot.worker?.child.kill('SIGKILL')
  slot.worker = null
}

/** Frees the memory when the deleted or edited model is the loaded one. */
export function stopMlxWorkerOf(modelId: string): void {
  if (slot.worker?.modelId === modelId) {
    stopMlxWorker()
  }
}

async function workerFor(params: RunMlxParams): Promise<Worker> {
  const message = loadMessageOf(params)
  const loadKey = JSON.stringify(message)

  if (!isNil(slot.worker) && slot.worker.loadKey === loadKey) {
    return slot.worker
  }

  stopMlxWorker()

  const worker = startWorker(params, loadKey)

  slot.worker = worker

  try {
    await askWorker(worker, {
      message,
      isDone: (reply) => {
        return reply.type === 'loaded'
      },
    })
  } catch (error) {
    // Half a model must not serve the next run with the same settings.
    if (slot.worker === worker) {
      stopMlxWorker()
    }

    throw error
  }

  return worker
}

function startWorker(params: RunMlxParams, loadKey: string): Worker {
  const { model } = params
  const root = mlxEngineDir()
  const tempDir = createWorkerTempDir()

  const child = spawn(
    path.join(root, 'python/bin/python3.12'),
    ['-I', '-B', path.join(root, 'worker.py'), model.runtime],
    {
      cwd: root,
      // Nothing of the app's environment, so no key or token can reach Python.
      env: {
        PATH: `${MLX_BIN_DIR}:/usr/bin:/bin`,
        HOME: root,
        LANG: 'en_US.UTF-8',
        NODE_ENV: 'production',
        // Python cannot clean up after a run that is stopped, so its files live where the app can.
        TMPDIR: tempDir,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  )

  const worker: Worker = {
    modelId: model.id,
    loadKey,
    residentBytes: residentBytesOf(params),
    child,
    waiter: null,
    stderr: '',
  }

  createInterface({ input: child.stdout }).on('line', (line) => {
    const message = parseMessage(line)

    if (!isNil(message)) {
      worker.waiter?.onMessage(message)
    }
  })

  child.stderr.on('data', (chunk: Buffer) => {
    worker.stderr = `${worker.stderr}${chunk.toString('utf8')}`.slice(-STDERR_TAIL_CHARS)
  })

  // A write after the process ended reports here. The exit handler has the reason.
  child.stdin.on('error', () => {})

  const handleEnd = (): void => {
    if (slot.worker === worker) {
      slot.worker = null
    }

    void removeWorkerTempDir(tempDir)

    if (!child.killed) {
      console.error('[mlx] worker stopped', worker.stderr)
    }

    worker.waiter?.onExit(new Error('The MLX engine stopped. It starts again on the next run.'))
  }

  child.once('error', handleEnd)
  child.once('exit', handleEnd)

  return worker
}

/** The video runtime and a streamed model drop their parts after a run, so nothing stays. */
function residentBytesOf(run: MlxRun): number {
  const { isStreamed, weightsBytes } = runShapeOf(run)

  if (run.model.kind === 'video' || isStreamed) {
    return 0
  }

  return weightsBytes
}

/**
 * Steps count from one, and the one named here only starts now, so it is not finished.
 * A percent below 0 would make the whole job reply invalid, and its end would go unseen.
 */
export function stepPercent(step: number, total: number): number {
  return clamp(Math.round(((step - 1) / total) * 100), 0, 100)
}

interface RequestParams {
  message: unknown
  isDone: (message: WorkerMessage) => boolean
  onProgress?: (percent: number) => void
}

function askWorker(worker: Worker, params: RequestParams): Promise<void> {
  const { message, isDone, onProgress } = params

  return new Promise((resolve, reject) => {
    worker.waiter = {
      onMessage: (reply) => {
        if (reply.type === 'progress') {
          onProgress?.(stepPercent(reply.step, reply.total))
        } else if (reply.type === 'error') {
          worker.waiter = null
          reject(new Error(reply.message))
        } else if (isDone(reply)) {
          worker.waiter = null
          resolve()
        }
      },
      onExit: (error) => {
        worker.waiter = null
        reject(error)
      },
    }

    worker.child.stdin.write(`${JSON.stringify(message)}\n`)
  })
}

function clearIdle(): void {
  if (!isNil(slot.idle)) {
    clearTimeout(slot.idle)
    slot.idle = null
  }
}

function startIdle(): void {
  clearIdle()
  slot.idle = setTimeout(stopMlxWorker, IDLE_MS)
  slot.idle.unref()
}
