import 'server-only'

import path from 'node:path'

import { isNil } from 'lodash-es'

import { MODEL_POOL_IDLE_MS } from '@/core/constants'

import { globalState } from '../../global-state'
import type { EngineWorker } from './engine-process'
import type { InferClient } from './infer-client'
import {
  DEFAULT_OPTIONS,
  makeRoom,
  type ModelPoolOptions,
  unloadAboveCap,
} from './model-pool-memory'
import { clearIdle, evict } from './worker-lifecycle'

const MB = 1024 * 1024

/**
 * One loaded ONNX model. The pool keeps at most MODEL_POOL_MAX entries.
 */
interface ModelPoolEntry<TClient = InferClient> {
  worker: EngineWorker
  client: TClient
  lastUsedAt: number
  estimatedMb: number
  holders: number
}

interface ModelPoolStats {
  loaded: number
  busy: number
  estimatedMb: number
  childRssMb: number
  pids: number[]
}

/**
 * What the pool needs to open a model. The client gets the pool's worker,
 * so the pool stays the only owner of workers and sessions.
 */
interface ModelPoolSpec<TClient = InferClient> {
  tool: string
  modelPath: string
  spawn: () => EngineWorker | Promise<EngineWorker>
  createClient: (spawn: () => EngineWorker | Promise<EngineWorker>) => TClient
  onUnload?: () => void
}

export interface ModelPool {
  register<TClient = InferClient>(spec: ModelPoolSpec<TClient>): string
  acquire<TClient = InferClient>(modelId: string): Promise<ModelPoolEntry<TClient>>
  release(modelId: string): void
  terminate(modelId: string): Promise<void>
  stats(): ModelPoolStats
  close(): Promise<void>
}

/**
 * Id comes from the install folder, which is the built-in model id.
 */
function modelIdFromPath(modelPath: string): string {
  return path.basename(path.dirname(modelPath))
}

interface LoadedModel {
  modelId: string
  tool: string
  worker: EngineWorker
  client: unknown
  lastUsedAt: number
  estimatedMb: number
  holders: number
  exited: boolean
  idleTimer: NodeJS.Timeout | null
  onUnload: (() => void) | undefined
}

interface LoadParams {
  modelId: string
  spec: ModelPoolSpec<unknown>
  loaded: Map<string, LoadedModel>
}

async function loadModel(params: LoadParams, options: ModelPoolOptions): Promise<LoadedModel> {
  const { modelId, spec, loaded } = params

  const memory = await options.modelMemory(modelId)
  const worker = await spec.spawn()

  worker.unref()

  const client = spec.createClient(() => {
    return worker
  })

  const entry: LoadedModel = {
    modelId,
    tool: spec.tool,
    worker,
    client,
    lastUsedAt: Date.now(),
    estimatedMb: memory.estimatedMb,
    holders: 0,
    exited: false,
    idleTimer: null,
    onUnload: spec.onUnload,
  }

  worker.onExit(() => {
    entry.exited = true
    entry.onUnload?.()

    if (loaded.get(modelId) === entry) {
      clearIdle(entry)
      loaded.delete(modelId)
    }
  })

  loaded.set(modelId, entry)

  return entry
}

function poolStats(loaded: Map<string, LoadedModel>): ModelPoolStats {
  let busy = 0
  let estimatedMb = 0
  let childRssMb = 0
  const pids: number[] = []

  for (const entry of loaded.values()) {
    if (entry.holders > 0) {
      busy += 1
    }

    estimatedMb += entry.estimatedMb
    childRssMb += Math.round(entry.worker.rssBytes / MB)

    if (!isNil(entry.worker.pid)) {
      pids.push(entry.worker.pid)
    }
  }

  return { loaded: loaded.size, busy, estimatedMb, childRssMb, pids }
}

async function closePool(loaded: Map<string, LoadedModel>): Promise<void> {
  const closing = []

  for (const entry of [...loaded.values()]) {
    clearIdle(entry)
    loaded.delete(entry.modelId)
    closing.push(entry.worker.terminate())
  }

  await Promise.all(closing)
}

/**
 * Drops one model and kills its child, so a cancelled run leaves nothing alive.
 * The entry goes first, so a concurrent acquire spawns a fresh child.
 */
async function terminateModel(loaded: Map<string, LoadedModel>, modelId: string): Promise<void> {
  const entry = loaded.get(modelId)

  if (isNil(entry)) {
    return
  }

  loaded.delete(modelId)

  await entry.worker.terminate()
}

interface IdleParams {
  modelId: string
  entry: LoadedModel
  loaded: Map<string, LoadedModel>
}

/**
 * Evicts the model once it stays unused for the idle window.
 */
function scheduleIdle(params: IdleParams): void {
  const { modelId, entry, loaded } = params

  const timer = setTimeout(() => {
    const current = loaded.get(modelId)

    if (!isNil(current) && current.holders === 0) {
      void evict(current, loaded)
    }
  }, MODEL_POOL_IDLE_MS)

  timer.unref()
  entry.idleTimer = timer
}

/**
 * Drops a child that terminated before its exit event landed, so the next
 * acquire spawns a fresh one instead of posting into a corpse.
 */
function dropTerminated(loaded: Map<string, LoadedModel>): void {
  for (const [modelId, entry] of loaded) {
    if (entry.worker.isTerminated?.() !== true) {
      continue
    }

    clearIdle(entry)
    loaded.delete(modelId)
  }
}

export function createModelPool(options: ModelPoolOptions = DEFAULT_OPTIONS): ModelPool {
  const specs = new Map<string, ModelPoolSpec<unknown>>()
  const loaded = new Map<string, LoadedModel>()
  const loading = new Map<string, Promise<LoadedModel>>()

  // One gate around making room plus loading, so parallel acquires cannot both pass the cap.
  let loadGate: Promise<void> = Promise.resolve()

  function withLoadLock<T>(task: () => Promise<T>): Promise<T> {
    const result = loadGate.then(task, task)

    loadGate = result.then(
      () => {},
      () => {},
    )

    return result
  }

  function register<TClient>(spec: ModelPoolSpec<TClient>): string {
    const modelId = modelIdFromPath(spec.modelPath)

    if (!loaded.has(modelId)) {
      specs.set(modelId, spec)
    }

    return modelId
  }

  async function acquire<TClient>(modelId: string): Promise<ModelPoolEntry<TClient>> {
    dropTerminated(loaded)

    const existing = loaded.get(modelId)

    if (!isNil(existing)) {
      clearIdle(existing)

      existing.holders += 1
      existing.lastUsedAt = Date.now()

      return existing as ModelPoolEntry<TClient>
    }

    const spec = specs.get(modelId)

    if (isNil(spec)) {
      throw new Error(`No model registered for ${modelId}`)
    }

    let pending = loading.get(modelId)

    if (isNil(pending)) {
      const task = withLoadLock(async () => {
        await makeRoom({ modelId, tool: spec.tool, loaded }, options)

        return loadModel({ modelId, spec, loaded }, options)
      })

      pending = task
      loading.set(modelId, task)

      void task
        .catch(() => {})
        .finally(() => {
          loading.delete(modelId)
        })
    }

    const entry = await pending

    entry.holders += 1
    entry.lastUsedAt = Date.now()

    return entry as ModelPoolEntry<TClient>
  }

  function release(modelId: string): void {
    const entry = loaded.get(modelId)

    if (isNil(entry)) {
      return
    }

    entry.holders = Math.max(0, entry.holders - 1)
    entry.lastUsedAt = Date.now()

    if (entry.holders > 0) {
      return
    }

    clearIdle(entry)
    void unloadAboveCap(loaded)
    scheduleIdle({ modelId, entry, loaded })
  }

  function terminate(modelId: string): Promise<void> {
    return terminateModel(loaded, modelId)
  }

  function stats(): ModelPoolStats {
    return poolStats(loaded)
  }

  function close(): Promise<void> {
    return closePool(loaded)
  }

  return { register, acquire, release, terminate, stats, close }
}

/**
 * One pool per process, so a route bundle's duplicate module still shares it.
 */
export const modelPool = globalState<ModelPool>('modelPool', () => {
  return createModelPool()
})

/**
 * Acquires the model, runs the callback and releases it even on failure.
 */
export async function withModel<TClient, TResult>(
  modelId: string,
  run: (client: TClient) => Promise<TResult>,
): Promise<TResult> {
  const entry = await modelPool.acquire<TClient>(modelId)

  try {
    return await run(entry.client)
  } finally {
    modelPool.release(modelId)
  }
}
