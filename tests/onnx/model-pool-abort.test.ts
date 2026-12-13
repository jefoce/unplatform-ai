import { describe, expect, it } from 'vitest'

import type { EngineWorker } from '@/server/tools/onnx/engine-process'
import { createInferClient, type InferClient } from '@/server/tools/onnx/infer-client'
import { createModelPool } from '@/server/tools/onnx/model-pool'

interface WorkerState {
  terminated: boolean
}

class FakeWorker implements EngineWorker {
  readonly pid = undefined
  rssBytes = 0

  private readonly exitListeners: Array<(code: number | null) => void> = []
  private readonly workerState: WorkerState
  private readonly isSyncExit: boolean

  constructor(state: WorkerState, isSyncExit = true) {
    this.workerState = state
    this.isSyncExit = isSyncExit
  }

  unref(): void {}

  isReady(): boolean {
    return true
  }

  isTerminated(): boolean {
    return this.workerState.terminated
  }

  onMessage(): void {}

  onError(): void {}

  onExit(listener: (code: number | null) => void): void {
    this.exitListeners.push(listener)
  }

  onceExit(listener: (code: number | null) => void): void {
    this.exitListeners.push(listener)
  }

  postMessage(): void {}

  fireExit(): void {
    for (const listener of this.exitListeners.splice(0)) {
      listener(null)
    }
  }

  async terminate(): Promise<void> {
    this.workerState.terminated = true

    if (this.isSyncExit) {
      this.fireExit()
    }
  }
}

function recordingSpawn(states: WorkerState[], isSyncExit = true): () => FakeWorker {
  return () => {
    const state: WorkerState = { terminated: false }

    states.push(state)

    return new FakeWorker(state, isSyncExit)
  }
}

describe('model pool abort', () => {
  it('drops an aborted model and spawns a fresh child on the next acquire', async () => {
    const states: WorkerState[] = []

    const spawn = recordingSpawn(states)

    const modelPath = '/models/repool/model.onnx'
    const pool = createModelPool()

    const modelId = pool.register<InferClient>({
      tool: 'repool',
      modelPath,
      spawn,
      createClient: (workerSpawn) => {
        return createInferClient({ spawn: workerSpawn, tool: 'repool', modelPath })
      },
    })

    const first = await pool.acquire<InferClient>(modelId)
    const controller = new AbortController()

    const run = first.client.run(
      { kind: 'rgb', width: 1, height: 1, data: new Uint8Array(3) },
      controller.signal,
    )

    const rejected = expect(run).rejects.toThrow('The repool run was cancelled')

    controller.abort()
    await rejected

    expect(states[0]?.terminated).toBe(true)
    expect(pool.stats().loaded).toBe(0)

    pool.release(modelId)

    const second = await pool.acquire<InferClient>(modelId)

    expect(states).toHaveLength(2)
    expect(second.worker).not.toBe(first.worker)
  })

  it('terminate kills an idle model and the next acquire spawns a fresh child', async () => {
    const states: WorkerState[] = []

    const spawn = recordingSpawn(states)

    const modelPath = '/models/repool-idle/model.onnx'
    const pool = createModelPool()

    const modelId = pool.register<InferClient>({
      tool: 'repool-idle',
      modelPath,
      spawn,
      createClient: (workerSpawn) => {
        return createInferClient({ spawn: workerSpawn, tool: 'repool-idle', modelPath })
      },
    })

    const first = await pool.acquire<InferClient>(modelId)

    pool.release(modelId)
    await pool.terminate(modelId)

    expect(states[0]?.terminated).toBe(true)
    expect(pool.stats().loaded).toBe(0)

    const second = await pool.acquire<InferClient>(modelId)

    expect(states).toHaveLength(2)
    expect(second.worker).not.toBe(first.worker)
  })
})

describe('model pool raced exit', () => {
  it('drops a terminated child before the exit event lands', async () => {
    const states: WorkerState[] = []
    const spawn = recordingSpawn(states, false)
    const modelPath = '/models/repool-lag/model.onnx'
    const pool = createModelPool()

    const modelId = pool.register<InferClient>({
      tool: 'repool-lag',
      modelPath,
      spawn,
      createClient: (workerSpawn) => {
        return createInferClient({ spawn: workerSpawn, tool: 'repool-lag', modelPath })
      },
    })

    const first = await pool.acquire<InferClient>(modelId)
    const controller = new AbortController()

    const run = first.client.run(
      { kind: 'rgb', width: 1, height: 1, data: new Uint8Array(3) },
      controller.signal,
    )

    const rejected = expect(run).rejects.toThrow('The repool-lag run was cancelled')

    controller.abort()
    await rejected

    // The real child says terminate at once but fires exit later.
    expect(states[0]?.terminated).toBe(true)
    pool.release(modelId)

    const second = await pool.acquire<InferClient>(modelId)

    expect(states).toHaveLength(2)
    expect(second.worker).not.toBe(first.worker)

    await pool.close()
  })
})
