import type { Worker } from 'node:worker_threads'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { MODEL_POOL_IDLE_MS } from '@/core/constants'
import {
  createModelPool,
  type ModelPool,
  type ModelPoolMemory,
} from '@/server/tools/onnx/model-pool'

const MB = 1024 * 1024
const HUGE = 64 * 1024 * MB

interface TestClient {
  modelId: string
}

interface WorkerState {
  terminated: boolean
}

function fakeWorker(state: WorkerState): Worker {
  const exitListeners: Array<() => void> = []

  function finish(): void {
    state.terminated = true

    for (const listener of exitListeners.splice(0)) {
      listener()
    }
  }

  const worker = {
    unref: () => {},
    on: (event: string, listener: () => void) => {
      if (event === 'exit') {
        exitListeners.push(listener)
      }

      return worker
    },
    once: (event: string, listener: () => void) => {
      if (event === 'exit') {
        exitListeners.push(listener)
      }

      return worker
    },
    postMessage: (message: { type?: string }) => {
      if (message.type === 'close') {
        finish()
      }
    },
    terminate: async () => {
      finish()

      return 0
    },
  }

  return worker as unknown as Worker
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

  it('refuses when the floor still does not fit after every eviction', async () => {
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

    await pool.acquire(warm)
    pool.release(warm)

    free = 3000 * MB

    await expect(pool.acquire(cold)).rejects.toThrow(
      'Not enough free memory for tool-cold. Close other apps or try a smaller option.',
    )

    expect(pool.stats().loaded).toBe(0)
  })
})
