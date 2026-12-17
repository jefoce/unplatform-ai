import { afterEach, describe, expect, it, vi } from 'vitest'

import { MODEL_POOL_IDLE_MS } from '@/core/constants'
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

function fakeWorker(state: WorkerState): EngineWorker {
  return new FakeWorker(state)
}

interface RegisterParams {
  pool: ModelPool
  modelId: string
  states: WorkerState[]
}

function register(params: RegisterParams): string {
  const { pool, modelId, states } = params

  return pool.register<TestClient>({
    tool: `tool-${modelId}`,
    modelPath: `/models/${modelId}/model.onnx`,
    spawn: () => {
      const state: WorkerState = { terminated: false }

      states.push(state)

      return fakeWorker(state)
    },
    createClient: () => {
      return { modelId }
    },
  })
}

function memoryOf(minFreeMemoryMb: number, estimatedMb: number): ModelPoolMemory {
  return { minFreeMemoryMb, estimatedMb }
}

function roomyPool(): ModelPool {
  return createModelPool({
    freeMemory: () => {
      return HUGE
    },
    modelMemory: () => {
      return memoryOf(0, 100)
    },
  })
}

describe('model pool capacity', () => {
  it('evicts the least recently used idle model for a fourth', async () => {
    const states: WorkerState[] = []
    const pool = roomyPool()
    const first = register({ pool, modelId: 'first', states })
    const second = register({ pool, modelId: 'second', states })
    const third = register({ pool, modelId: 'third', states })
    const fourth = register({ pool, modelId: 'fourth', states })

    const firstEntry = await pool.acquire<TestClient>(first)

    pool.release(first)
    await pool.acquire(second)
    pool.release(second)
    await pool.acquire(third)
    pool.release(third)

    await pool.acquire(fourth)
    pool.release(fourth)

    expect(pool.stats().loaded).toBe(3)

    const again = await pool.acquire<TestClient>(first)

    expect(again.worker).not.toBe(firstEntry.worker)
    expect(pool.stats().loaded).toBe(3)
  })

  it('never evicts a busy model', async () => {
    const states: WorkerState[] = []
    const pool = roomyPool()
    const busy = register({ pool, modelId: 'busy', states })
    const second = register({ pool, modelId: 'second', states })
    const third = register({ pool, modelId: 'third', states })
    const fourth = register({ pool, modelId: 'fourth', states })

    const busyEntry = await pool.acquire<TestClient>(busy)

    await pool.acquire(second)
    pool.release(second)
    await pool.acquire(third)
    pool.release(third)

    await pool.acquire(fourth)
    pool.release(fourth)

    const held = await pool.acquire<TestClient>(busy)

    expect(held.worker).toBe(busyEntry.worker)

    expect(
      states.filter((state) => {
        return state.terminated
      }).length,
    ).toBe(1)
  })

  it('keeps a model busy until every holder releases it', async () => {
    const pool = roomyPool()
    const one = register({ pool, modelId: 'one', states: [] })

    await Promise.all([pool.acquire(one), pool.acquire(one)])

    pool.release(one)

    expect(pool.stats().busy).toBe(1)

    pool.release(one)

    expect(pool.stats().busy).toBe(0)
  })
})

describe('model pool idle time', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('unloads a model after the idle time', async () => {
    vi.useFakeTimers()

    const states: WorkerState[] = []
    const pool = roomyPool()
    const id = register({ pool, modelId: 'idle', states })

    await pool.acquire(id)
    pool.release(id)

    expect(pool.stats().loaded).toBe(1)

    vi.advanceTimersByTime(MODEL_POOL_IDLE_MS)

    expect(pool.stats().loaded).toBe(0)
    expect(states.at(0)?.terminated).toBe(true)
  })
})

describe('model pool memory floor', () => {
  it('evicts idle models when free memory is under the floor', async () => {
    const states: WorkerState[] = []
    let free = HUGE

    const pool = createModelPool({
      freeMemory: () => {
        return free
      },
      modelMemory: () => {
        return memoryOf(4096, 500)
      },
    })

    const warm = register({ pool, modelId: 'warm', states })
    const cold = register({ pool, modelId: 'cold', states })

    const warmEntry = await pool.acquire<TestClient>(warm)

    pool.release(warm)

    free = 3700 * MB
    await pool.acquire(cold)
    pool.release(cold)

    expect(states.at(0)?.terminated).toBe(true)
    expect(pool.stats().loaded).toBe(1)

    free = HUGE
    const again = await pool.acquire<TestClient>(warm)

    expect(again.worker).not.toBe(warmEntry.worker)
  })

  it('refuses when the machine has less total memory than the floor', async () => {
    const states: WorkerState[] = []
    let free = HUGE

    const pool = createModelPool({
      freeMemory: () => {
        return free
      },
      totalMemory: () => {
        return 2048 * MB
      },
      modelMemory: () => {
        return memoryOf(4096, 500)
      },
    })

    const warm = register({ pool, modelId: 'warm', states })
    const cold = register({ pool, modelId: 'cold', states })

    await pool.acquire(warm)
    pool.release(warm)

    free = 3000 * MB

    await expect(pool.acquire(cold)).rejects.toThrow(
      'Not enough memory: 4096 MB needed, 3500 MB available.',
    )

    expect(pool.stats().loaded).toBe(0)
  })

  it('runs with a warning when available memory is low but total memory fits', async () => {
    const states: WorkerState[] = []
    let free = HUGE
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const pool = createModelPool({
      freeMemory: () => {
        return free
      },
      totalMemory: () => {
        return HUGE
      },
      modelMemory: () => {
        return memoryOf(4096, 500)
      },
    })

    const warm = register({ pool, modelId: 'warm', states })
    const cold = register({ pool, modelId: 'cold', states })

    await pool.acquire(warm)
    pool.release(warm)

    free = 3000 * MB

    await pool.acquire(cold)

    expect(pool.stats().loaded).toBe(1)
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('running anyway'))

    warn.mockRestore()
  })
})

describe('model pool close', () => {
  it('close terminates every loaded worker and empties the pool', async () => {
    const states: WorkerState[] = []
    const pool = roomyPool()
    const warm = register({ pool, modelId: 'warm', states })
    const cold = register({ pool, modelId: 'cold', states })

    await pool.acquire(warm)
    await pool.acquire(cold)

    expect(pool.stats().loaded).toBe(2)

    await pool.close()

    expect(pool.stats().loaded).toBe(0)

    expect(
      states.every((state) => {
        return state.terminated
      }),
    ).toBe(true)
  })
})
