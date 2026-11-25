import 'server-only'

import os from 'node:os'
import type { Worker } from 'node:worker_threads'

import { isNil } from 'lodash-es'

import { MODEL_POOL_IDLE_MS, MODEL_POOL_MAX } from '@/core/constants'

import type { InferClient } from './infer-client'

type TimeoutId = ReturnType<typeof setTimeout>

/**
 * One loaded ONNX model. The pool keeps at most MODEL_POOL_MAX entries.
 */
export interface ModelPoolEntry {
  worker: Worker
  client: InferClient
  lastUsedAt: number
  estimatedMb: number
  busy: boolean
}

export interface ModelPoolStats {
  loaded: number
  busy: number
  estimatedMb: number
}

export interface LoadedModel {
  worker: Worker
  client: InferClient
  estimatedMb: number
  minFreeMemoryMb: number
}

export type ModelLoader = (modelId: string) => Promise<LoadedModel>

export interface ModelPool {
  acquire(modelId: string): Promise<ModelPoolEntry>
  release(modelId: string): void
  stats(): ModelPoolStats
}

interface PooledModel extends ModelPoolEntry {
  modelId: string
  minFreeMemoryMb: number
  idleTimer: TimeoutId | null
  waiters: Array<() => void>
}

const entries = new Map<string, PooledModel>()

let loader: ModelLoader | null = null

/**
 * The engines group registers the worker factory before the pool is used.
 */
export function setModelLoader(next: ModelLoader): void {
  loader = next
}

function freeMemoryMb(): number {
  return Math.floor(os.freemem() / (1024 * 1024))
}

function clearIdleTimer(entry: PooledModel): void {
  if (!isNil(entry.idleTimer)) {
    clearTimeout(entry.idleTimer)
    entry.idleTimer = null
  }
}

function unload(entry: PooledModel): void {
  clearIdleTimer(entry)
  entries.delete(entry.modelId)
  void entry.worker.terminate()
}

function scheduleIdleUnload(entry: PooledModel): void {
  clearIdleTimer(entry)

  entry.idleTimer = setTimeout(() => {
    if (!entry.busy && entries.get(entry.modelId) === entry) {
      unload(entry)
    }
  }, MODEL_POOL_IDLE_MS)

  entry.idleTimer.unref()
}

function leastRecentlyUsedIdle(): PooledModel | null {
  let victim: PooledModel | null = null

  for (const entry of entries.values()) {
    if (entry.busy) {
      continue
    }

    if (isNil(victim) || entry.lastUsedAt < victim.lastUsedAt) {
      victim = entry
    }
  }

  return victim
}

function evictIdle(): boolean {
  const victim = leastRecentlyUsedIdle()

  if (isNil(victim)) {
    return false
  }

  unload(victim)

  return true
}

function waitForRelease(entry: PooledModel): Promise<void> {
  return new Promise((resolve) => {
    entry.waiters.push(resolve)
  })
}

function markBusy(entry: PooledModel): ModelPoolEntry {
  clearIdleTimer(entry)
  entry.busy = true
  entry.lastUsedAt = Date.now()

  return entry
}

async function makeRoom(): Promise<void> {
  while (entries.size >= MODEL_POOL_MAX) {
    if (evictIdle()) {
      continue
    }

    const busy = [...entries.values()].find((entry) => {
      return entry.busy
    })

    if (isNil(busy)) {
      return
    }

    await waitForRelease(busy)
  }
}

async function load(modelId: string): Promise<PooledModel> {
  if (isNil(loader)) {
    throw new Error('The model pool has no loader')
  }

  await makeRoom()

  const loaded = await loader(modelId)

  if (freeMemoryMb() < loaded.minFreeMemoryMb) {
    while (evictIdle()) {
      if (freeMemoryMb() >= loaded.minFreeMemoryMb) {
        break
      }
    }
  }

  if (freeMemoryMb() < loaded.minFreeMemoryMb) {
    void loaded.worker.terminate()

    throw new Error(`Not enough free memory to load ${modelId}`)
  }

  return {
    modelId,
    worker: loaded.worker,
    client: loaded.client,
    estimatedMb: loaded.estimatedMb,
    minFreeMemoryMb: loaded.minFreeMemoryMb,
    lastUsedAt: Date.now(),
    busy: false,
    idleTimer: null,
    waiters: [],
  }
}

async function acquire(modelId: string): Promise<ModelPoolEntry> {
  const existing = entries.get(modelId)

  if (!isNil(existing)) {
    if (existing.busy) {
      await waitForRelease(existing)
    }

    const current = entries.get(modelId)

    if (!isNil(current)) {
      return markBusy(current)
    }
  }

  const created = await load(modelId)

  entries.set(modelId, created)

  return markBusy(created)
}

function release(modelId: string): void {
  const entry = entries.get(modelId)

  if (isNil(entry)) {
    return
  }

  entry.busy = false
  entry.lastUsedAt = Date.now()

  const waiter = entry.waiters.shift()

  if (!isNil(waiter)) {
    waiter()

    return
  }

  scheduleIdleUnload(entry)
}

function stats(): ModelPoolStats {
  let busy = 0
  let estimatedMb = 0

  for (const entry of entries.values()) {
    if (entry.busy) {
      busy += 1
    }

    estimatedMb += entry.estimatedMb
  }

  return { loaded: entries.size, busy, estimatedMb }
}

export const modelPool: ModelPool = { acquire, release, stats }
