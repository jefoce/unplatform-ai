import 'server-only'

import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import path from 'node:path'
import { createInterface } from 'node:readline'

import { clamp, isNil } from 'lodash-es'

import { type MlxInstalledModel, mlxWeightsBytes } from '@/core/mlx/installed-model'

import { globalState } from '../global-state'
import { MLX_BIN_DIR, mlxEngineDir } from './engine'
import { modelFilesDir } from './installed-models'
import {
  assertNoSwap,
  isSwapAllowed,
  outOfMemoryError,
  runShapeOf,
  watchMemoryPressure,
} from './memory-guard'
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

export interface RunMlxParams {
  model: MlxInstalledModel
  jobId: string
  prompt: string
  width: number
  height: number
  seed: number
  steps: number | null
  guidance: number | null
  seconds: number | null
  images: readonly string[]
  output: string
  signal: AbortSignal
  onProgress: (percent: number) => void
}

export async function runMlx(params: RunMlxParams): Promise<void> {
  const { model, signal, onProgress } = params

  signal.throwIfAborted()
  clearIdle()

  // Someone who accepted swap keeps the run, also under pressure. Stop is on the card.
  const canSwap = isSwapAllowed(params)

  if (!canSwap) {
    await assertNoSwap(params, loadedModelBytes())
  }

  // A stop can arrive while the memory is read.
  signal.throwIfAborted()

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
    const worker = await workerFor(model)

    await request(worker, {
      message: {
        type: 'generate',
        id: params.jobId,
        prompt: params.prompt,
        width: params.width,
        height: params.height,
        seed: params.seed,
        steps: params.steps,
        guidance: params.guidance,
        enlarge: runShapeOf(params).isEnlarged,
        seconds: params.seconds,
        images: params.images,
        output: params.output,
      },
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

async function workerFor(model: MlxInstalledModel): Promise<Worker> {
  if (!isNil(slot.worker) && slot.worker.modelId === model.id) {
    return slot.worker
  }

  stopMlxWorker()

  const worker = startWorker(model)

  slot.worker = worker

  await request(worker, {
    message: { type: 'load', path: modelFilesDir(model.id), base: model.base },
    isDone: (message) => {
      return message.type === 'loaded'
    },
  })

  return worker
}

function startWorker(model: MlxInstalledModel): Worker {
  const root = mlxEngineDir()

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
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  )

  const worker: Worker = {
    modelId: model.id,
    residentBytes: residentBytesOf(model),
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

    if (!child.killed) {
      console.error('[mlx] worker stopped', worker.stderr)
    }

    worker.waiter?.onExit(new Error('The MLX engine stopped. It starts again on the next run.'))
  }

  child.once('error', handleEnd)
  child.once('exit', handleEnd)

  return worker
}

/** The video runtime drops its parts after a run, so nothing of it stays. */
function residentBytesOf(model: MlxInstalledModel): number {
  if (model.kind === 'video') {
    return 0
  }

  return mlxWeightsBytes(model.files)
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

function request(worker: Worker, params: RequestParams): Promise<void> {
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
