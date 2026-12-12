import { describe, expect, it } from 'vitest'

import { isRecord } from '@/core/guards'
import type { EngineWorker } from '@/server/tools/onnx/engine-process'
import { createModelPool, type ModelPool } from '@/server/tools/onnx/model-pool'
import type { ModelPoolMemory } from '@/server/tools/onnx/model-pool-memory'

const MB = 1024 * 1024
const HUGE = 64 * 1024 * MB

interface TestClient {
  modelId: string
}

interface WorkerState {
  terminated: boolean
}

class FakeWorker implements EngineWorker {
  readonly pid = undefined
  rssBytes = 0

  private readonly exitListeners: Array<(code: number | null) => void> = []
  private readonly workerState: WorkerState

  constructor(state: WorkerState) {
    this.workerState = state
  }

  unref(): void {}

  isReady(): boolean {
    return true
  }

  onMessage(): void {}

  onError(): void {}

  onExit(listener: (code: number | null) => void): void {
    this.exitListeners.push(listener)
  }

  onceExit(listener: (code: number | null) => void): void {
    this.exitListeners.push(listener)
  }

  postMessage(message: unknown): void {
    if (isRecord(message) && message.type === 'close') {
      this.finish()
    }
  }

  async terminate(): Promise<void> {
    this.finish()
  }

  private finish(): void {
    this.workerState.terminated = true

    for (const listener of this.exitListeners.splice(0)) {
      listener(null)
    }
  }
}

function memoryOf(): ModelPoolMemory {
  return { minFreeMemoryMb: 0, estimatedMb: 100 }
}

function budgetPool(): ModelPool {
  return createModelPool({
    freeMemory: () => {
      return HUGE
    },
    childBudgetBytes: 1024 * MB,
    modelMemory: () => {
      return memoryOf()
    },
  })
}

interface RegisterOneParams {
  pool: ModelPool
  modelId: string
  states: WorkerState[]
  workers: Map<string, FakeWorker>
}

function registerOne(params: RegisterOneParams): string {
  const { pool, modelId, states, workers } = params

  return pool.register<TestClient>({
    tool: `tool-${modelId}`,
    modelPath: `/models/${modelId}/model.onnx`,
    spawn: () => {
      const state: WorkerState = { terminated: false }
      const worker = new FakeWorker(state)

      states.push(state)
      workers.set(modelId, worker)

      return worker
    },
    createClient: () => {
      return { modelId }
    },
  })
}

describe('model pool child budget', () => {
  it('evicts an idle model when the child RSS budget would be exceeded', async () => {
    const states: WorkerState[] = []
    const workers = new Map<string, FakeWorker>()
    const pool = budgetPool()
    const warm = registerOne({ pool, modelId: 'warm', states, workers })
    const cold = registerOne({ pool, modelId: 'cold', states, workers })

    await pool.acquire(warm)

    const warmWorker = workers.get('warm')

    if (warmWorker === undefined) {
      throw new Error('missing warm worker')
    }

    warmWorker.rssBytes = 2 * 1024 * MB
    pool.release(warm)

    await pool.acquire(cold)
    pool.release(cold)

    expect(states.at(0)?.terminated).toBe(true)
    expect(pool.stats().loaded).toBe(1)
  })

  it('never evicts a busy model to meet the budget', async () => {
    const states: WorkerState[] = []
    const workers = new Map<string, FakeWorker>()
    const pool = budgetPool()
    const warm = registerOne({ pool, modelId: 'warm', states, workers })
    const cold = registerOne({ pool, modelId: 'cold', states, workers })

    await pool.acquire(warm)

    const warmWorker = workers.get('warm')

    if (warmWorker === undefined) {
      throw new Error('missing warm worker')
    }

    warmWorker.rssBytes = 2 * 1024 * MB

    await pool.acquire(cold)

    expect(states.at(0)?.terminated).toBe(false)
    expect(pool.stats().loaded).toBe(2)
  })
})
