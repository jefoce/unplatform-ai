import 'server-only'

import os from 'node:os'

import { isNil } from 'lodash-es'

import { MODEL_POOL_MAX, TOOL_MEMORY_BUDGET_BYTES } from '@/core/constants'
import { LowMemoryError } from '@/core/tools/low-memory-error'

import { findBuiltinModel } from '../../models/manifest'
import { modelBytesOnDisk } from '../../models/store'
import { readFreeMemory } from './memory-probe'
import { evict, type PooledWorker } from './worker-lifecycle'

const MB = 1024 * 1024

export interface ModelPoolMemory {
  minFreeMemoryMb: number
  estimatedMb: number
}

export interface ModelPoolOptions {
  freeMemory: () => number | Promise<number>
  totalMemory?: () => number
  modelMemory: (modelId: string) => ModelPoolMemory | Promise<ModelPoolMemory>
  childBudgetBytes?: number
}

interface RoomEntry extends PooledWorker {
  estimatedMb: number
  lastUsedAt: number
}

interface LoadParams<TEntry extends RoomEntry> {
  modelId: string
  tool: string
  loaded: Map<string, TEntry>
}

async function modelMemoryFromManifest(modelId: string): Promise<ModelPoolMemory> {
  const model = findBuiltinModel(modelId)

  if (isNil(model)) {
    return { minFreeMemoryMb: 0, estimatedMb: 0 }
  }

  const installed = await modelBytesOnDisk(model)
  const bytes = installed > 0 ? installed : model.archiveBytes

  return {
    minFreeMemoryMb: model.minFreeMemoryMb,
    estimatedMb: Math.ceil(bytes / MB),
  }
}

export const DEFAULT_OPTIONS: ModelPoolOptions = {
  freeMemory: readFreeMemory,
  totalMemory: os.totalmem,
  modelMemory: modelMemoryFromManifest,
  childBudgetBytes: TOOL_MEMORY_BUDGET_BYTES,
}

function oldestIdle<TEntry extends RoomEntry>(loaded: Map<string, TEntry>): TEntry | null {
  let oldest: TEntry | null = null

  for (const entry of loaded.values()) {
    if (entry.holders > 0) {
      continue
    }

    if (isNil(oldest) || entry.lastUsedAt < oldest.lastUsedAt) {
      oldest = entry
    }
  }

  return oldest
}

function childRssBytes<TEntry extends RoomEntry>(loaded: Map<string, TEntry>): number {
  let total = 0

  for (const entry of loaded.values()) {
    total += entry.worker.rssBytes
  }

  return total
}

interface ChildBudgetParams<TEntry extends RoomEntry> {
  loaded: Map<string, TEntry>
  incomingBytes: number
  budgetBytes: number
}

/**
 * Evicts idle models until the aggregate child RSS plus the incoming model fits
 * the tool memory budget. A busy model is never evicted, so a pool of running
 * tools may still exceed the budget.
 */
async function enforceChildBudget<TEntry extends RoomEntry>(
  params: ChildBudgetParams<TEntry>,
): Promise<void> {
  const { loaded, incomingBytes, budgetBytes } = params
  let total = childRssBytes(loaded) + incomingBytes

  while (total > budgetBytes) {
    const victim = oldestIdle(loaded)

    if (isNil(victim)) {
      return
    }

    total -= victim.worker.rssBytes
    await evict(victim, loaded)
  }
}

/**
 * Evicts the LRU idle model first, then models until the memory floor fits.
 * A busy model is never evicted.
 */
export async function makeRoom<TEntry extends RoomEntry>(
  params: LoadParams<TEntry>,
  options: ModelPoolOptions,
): Promise<void> {
  const { modelId, tool, loaded } = params

  while (loaded.size >= MODEL_POOL_MAX) {
    const victim = oldestIdle(loaded)

    if (isNil(victim)) {
      throw new Error(`The ${tool} model pool is full and every model is busy`)
    }

    await evict(victim, loaded)
  }

  const memory = await options.modelMemory(modelId)
  const required = memory.minFreeMemoryMb * MB

  let free = await options.freeMemory()

  while (free < required) {
    const victim = oldestIdle(loaded)

    if (isNil(victim)) {
      break
    }

    free += victim.estimatedMb * MB
    await evict(victim, loaded)
  }

  // The 1 GiB tool budget caps the sum of every summoned child, not one tool step.
  await enforceChildBudget({
    loaded,
    incomingBytes: memory.estimatedMb * MB,
    budgetBytes: options.childBudgetBytes ?? TOOL_MEMORY_BUDGET_BYTES,
  })

  if (free >= required) {
    return
  }

  // macOS compresses and swaps. A false refusal is worse than a slow run.
  const totalMemory = options.totalMemory ?? os.totalmem

  if (totalMemory() < required) {
    throw new LowMemoryError({
      requiredMb: Math.round(required / MB),
      availableMb: Math.round(free / MB),
      totalMb: Math.round(totalMemory() / MB),
    })
  }

  console.warn(
    `[model-pool] ${modelId} needs ${Math.round(required / MB)} MB, ${Math.round(
      free / MB,
    )} MB is available, running anyway`,
  )
}

/**
 * Drops idle models while the pool holds more than the cap.
 */
export async function unloadAboveCap<TEntry extends RoomEntry>(
  loaded: Map<string, TEntry>,
): Promise<void> {
  let victim = oldestIdle(loaded)

  while (loaded.size > MODEL_POOL_MAX && !isNil(victim)) {
    await evict(victim, loaded)
    victim = oldestIdle(loaded)
  }
}
