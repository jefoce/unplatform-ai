import 'server-only'

import os from 'node:os'
import path from 'node:path'
import type { Worker } from 'node:worker_threads'

import { isNil } from 'lodash-es'

import { MODEL_POOL_IDLE_MS, MODEL_POOL_MAX } from '@/core/constants'
import { LowMemoryError } from '@/core/tools/tool-types'

import { findBuiltinModel } from '../../models/manifest'
import type { InferClient } from './infer-client'
import { clearIdle, evict } from './worker-lifecycle'

const MB = 1024 * 1024

/**
 * One loaded ONNX model. The pool keeps at most MODEL_POOL_MAX entries.
 */
interface ModelPoolEntry<TClient = InferClient> {
  worker: Worker
  client: TClient
  lastUsedAt: number
  estimatedMb: number
  busy: boolean
}

interface ModelPoolStats {
  loaded: number
  busy: number
  estimatedMb: number
}

/**
 * What the pool needs to open a model. The client gets the pool's worker,
 * so the pool stays the only owner of workers and sessions.
 */
interface ModelPoolSpec<TClient = InferClient> {
  tool: string
  modelPath: string
  spawn: () => Worker
  createClient: (spawn: () => Worker) => TClient
}

export interface ModelPool {
  register<TClient = InferClient>(spec: ModelPoolSpec<TClient>): string
  acquire<TClient = InferClient>(modelId: string): Promise<ModelPoolEntry<TClient>>
  release(modelId: string): void
  stats(): ModelPoolStats
  close(): void
}

/**
 * Memory a model needs before the pool opens it.
 */
export interface ModelPoolMemory {
  minFreeMemoryMb: number
  estimatedMb: number
}

export interface ModelPoolOptions {
  freeMemory: () => number
  modelMemory: (modelId: string) => ModelPoolMemory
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
  worker: Worker
  client: unknown
  lastUsedAt: number
  estimatedMb: number
  busy: boolean
  exited: boolean
  idleTimer: NodeJS.Timeout | null
}

interface LoadParams {
  modelId: string
  spec: ModelPoolSpec<unknown>
  loaded: Map<string, LoadedModel>
}

function modelMemoryFromManifest(modelId: string): ModelPoolMemory {
  const model = findBuiltinModel(modelId)

  return {
    minFreeMemoryMb: model?.minFreeMemoryMb ?? 0,
    estimatedMb: Math.ceil((model?.archiveBytes ?? 0) / MB),
  }
}

let freeMemoryProbe: () => number = os.freemem

/**
 * Replaces the live free-memory probe. Tests inject a fixed value so the
 * suite does not race the real machine memory.
 */
export function setFreeMemoryProbe(probe: () => number): void {
  freeMemoryProbe = probe
}

const DEFAULT_OPTIONS: ModelPoolOptions = {
  freeMemory: () => {
    return freeMemoryProbe()
  },
  modelMemory: modelMemoryFromManifest,
}

function oldestIdle(loaded: Map<string, LoadedModel>): LoadedModel | null {
  let oldest: LoadedModel | null = null

  for (const entry of loaded.values()) {
    if (entry.busy) {
      continue
    }

    if (isNil(oldest) || entry.lastUsedAt < oldest.lastUsedAt) {
      oldest = entry
    }
  }

  return oldest
}

/**
 * Evicts the LRU idle model first, then models until the memory floor fits.
 * A busy model is never evicted.
 */
async function makeRoom(params: LoadParams, options: ModelPoolOptions): Promise<void> {
  const { modelId, spec, loaded } = params

  while (loaded.size >= MODEL_POOL_MAX) {
    const victim = oldestIdle(loaded)

    if (isNil(victim)) {
      throw new Error(`The ${spec.tool} model pool is full and every model is busy`)
    }

    await evict(victim, loaded)
  }

  const required = options.modelMemory(modelId).minFreeMemoryMb * MB
  let free = options.freeMemory()

  while (free < required) {
    const victim = oldestIdle(loaded)

    if (isNil(victim)) {
      throw new LowMemoryError({
        requiredMb: Math.round(required / MB),
        availableMb: Math.round(free / MB),
        totalMb: Math.round(os.totalmem() / MB),
      })
    }

    free += victim.estimatedMb * MB
    await evict(victim, loaded)
  }
}

/**
 * Drops idle models while the pool holds more than the cap.
 */
async function unloadAboveCap(loaded: Map<string, LoadedModel>): Promise<void> {
  let victim = oldestIdle(loaded)

  while (loaded.size > MODEL_POOL_MAX && !isNil(victim)) {
    await evict(victim, loaded)
    victim = oldestIdle(loaded)
  }
}

function loadModel(params: LoadParams, options: ModelPoolOptions): LoadedModel {
  const { modelId, spec, loaded } = params

  const worker = spec.spawn()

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
    estimatedMb: options.modelMemory(modelId).estimatedMb,
    busy: false,
    exited: false,
    idleTimer: null,
  }

  worker.on('exit', () => {
    entry.exited = true

    if (loaded.get(modelId) === entry) {
      clearIdle(entry)
      loaded.delete(modelId)
    }
  })

  loaded.set(modelId, entry)

  return entry
}

export function createModelPool(options: ModelPoolOptions = DEFAULT_OPTIONS): ModelPool {
  const specs = new Map<string, ModelPoolSpec<unknown>>()
  const loaded = new Map<string, LoadedModel>()
  const loading = new Map<string, Promise<LoadedModel>>()

  function register<TClient>(spec: ModelPoolSpec<TClient>): string {
    const modelId = modelIdFromPath(spec.modelPath)

    if (!loaded.has(modelId)) {
      specs.set(modelId, spec)
    }

    return modelId
  }

  async function acquire<TClient>(modelId: string): Promise<ModelPoolEntry<TClient>> {
    const existing = loaded.get(modelId)

    if (!isNil(existing)) {
      clearIdle(existing)

      existing.busy = true
      existing.lastUsedAt = Date.now()

      return existing as ModelPoolEntry<TClient>
    }

    const spec = specs.get(modelId)

    if (isNil(spec)) {
      throw new Error(`No model registered for ${modelId}`)
    }

    let pending = loading.get(modelId)

    if (isNil(pending)) {
      const task = (async () => {
        await makeRoom({ modelId, spec, loaded }, options)

        return loadModel({ modelId, spec, loaded }, options)
      })()

      pending = task
      loading.set(modelId, task)

      void task
        .catch(() => {})
        .finally(() => {
          loading.delete(modelId)
        })
    }

    const entry = await pending

    entry.busy = true
    entry.lastUsedAt = Date.now()

    return entry as ModelPoolEntry<TClient>
  }

  function release(modelId: string): void {
    const entry = loaded.get(modelId)

    if (isNil(entry)) {
      return
    }

    entry.busy = false
    entry.lastUsedAt = Date.now()

    clearIdle(entry)
    void unloadAboveCap(loaded)

    const timer = setTimeout(() => {
      const current = loaded.get(modelId)

      if (!isNil(current) && !current.busy) {
        void evict(current, loaded)
      }
    }, MODEL_POOL_IDLE_MS)

    timer.unref()
    entry.idleTimer = timer
  }

  function stats(): ModelPoolStats {
    let busy = 0
    let estimatedMb = 0

    for (const entry of loaded.values()) {
      if (entry.busy) {
        busy += 1
      }

      estimatedMb += entry.estimatedMb
    }

    return { loaded: loaded.size, busy, estimatedMb }
  }

  function close(): void {
    for (const entry of [...loaded.values()]) {
      void evict(entry, loaded)
    }
  }

  return { register, acquire, release, stats, close }
}

export const modelPool = createModelPool()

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
