import 'server-only'

import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import path from 'node:path'
import { createInterface } from 'node:readline'

import { clamp, isNil } from 'lodash-es'
import { z } from 'zod'

import type { MlxInstalledModel } from '@/core/mlx/installed-model'

import { globalState } from '../global-state'
import { MLX_BIN_DIR, mlxEngineDir } from './engine'
import { modelFilesDir } from './installed-models'

const IDLE_MS = 5 * 60 * 1000
const STDERR_TAIL_CHARS = 2000

const ReadySchema = z.object({ type: z.literal('ready') })
const LoadedSchema = z.object({ type: z.literal('loaded') })

const ProgressSchema = z.object({
  type: z.literal('progress'),
  id: z.string(),
  step: z.number().int(),
  total: z.number().int().positive(),
})

const DoneSchema = z.object({ type: z.literal('done'), id: z.string(), peakBytes: z.number() })

const ErrorSchema = z.object({
  type: z.literal('error'),
  id: z.string().nullable(),
  message: z.string(),
})

const WorkerMessageSchema = z.discriminatedUnion('type', [
  ReadySchema,
  LoadedSchema,
  ProgressSchema,
  DoneSchema,
  ErrorSchema,
])

type WorkerMessage = z.infer<typeof WorkerMessageSchema>

type IdleTimer = ReturnType<typeof setTimeout>

interface Waiter {
  onMessage: (message: WorkerMessage) => void
  onExit: (error: Error) => void
}

interface Worker {
  modelId: string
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

  // Ending the process stops the run at once and gives all memory back.
  signal.addEventListener('abort', stopMlxWorker, { once: true })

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
        seconds: params.seconds,
        images: params.images,
        output: params.output,
      },
      isDone: (message) => {
        return message.type === 'done'
      },
      onProgress,
    })
  } finally {
    signal.removeEventListener('abort', stopMlxWorker)
    startIdle()
  }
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

  const worker: Worker = { modelId: model.id, child, waiter: null, stderr: '' }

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

function parseMessage(line: string): WorkerMessage | null {
  try {
    return WorkerMessageSchema.safeParse(JSON.parse(line)).data ?? null
  } catch {
    return null
  }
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
