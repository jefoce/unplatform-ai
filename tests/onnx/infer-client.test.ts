import { afterEach, describe, expect, it, vi } from 'vitest'

import { INFER_DEADLINE_MS, MODEL_POOL_IDLE_MS } from '@/core/constants'
import type { EngineWorker } from '@/server/tools/onnx/engine-process'
import { createInferClient } from '@/server/tools/onnx/infer-client'

class FakeWorker implements EngineWorker {
  readonly pid = 1
  readonly rssBytes = 0

  messageCalls = 0
  terminated = false
  posted: Record<string, unknown>[] = []

  private messageListeners: ((message: unknown) => void)[] = []
  private errorListeners: ((error: Error) => void)[] = []
  private exitListeners: ((code: number | null) => void)[] = []

  onMessage(listener: (message: unknown) => void): void {
    this.messageCalls += 1
    this.messageListeners.push(listener)
  }

  onError(listener: (error: Error) => void): void {
    this.errorListeners.push(listener)
  }

  onExit(listener: (code: number | null) => void): void {
    this.exitListeners.push(listener)
  }

  onceExit(listener: (code: number | null) => void): void {
    this.exitListeners.push(listener)
  }

  unref(): void {}

  postMessage(message: unknown): void {
    this.posted.push(message as Record<string, unknown>)
  }

  terminate(): Promise<void> {
    this.terminated = true

    return Promise.resolve()
  }

  isReady(): boolean {
    return true
  }

  emit(message: unknown): void {
    for (const listener of this.messageListeners) {
      listener(message)
    }
  }
}

const input = { kind: 'rgb', width: 1, height: 1, data: new Uint8Array(3) }

const result = {
  type: 'result',
  id: 1,
  width: 1,
  height: 1,
  channels: 3,
  dtype: 'u8',
  data: new ArrayBuffer(3),
}

afterEach(() => {
  vi.useRealTimers()
})

describe('infer client', () => {
  it('attaches the worker listeners once across requests on one child', async () => {
    const worker = new FakeWorker()

    const client = createInferClient({
      spawn: () => {
        return worker
      },
      tool: 'test',
      modelPath: '/m.onnx',
    })

    const first = client.run(input)

    worker.emit({ type: 'bogus' })

    await expect(first).rejects.toThrow('The test worker sent an invalid message')
    expect(worker.messageCalls).toBe(1)

    const second = client.run(input)

    expect(worker.messageCalls).toBe(1)

    worker.emit(result)

    await expect(second).resolves.toMatchObject({ width: 1, height: 1, channels: 3 })
  })

  it('forwards child progress without settling the pending request', async () => {
    const worker = new FakeWorker()

    const client = createInferClient({
      spawn: () => {
        return worker
      },
      tool: 'test',
      modelPath: '/m.onnx',
    })

    const percents: number[] = []

    const pending = client.request({
      message: { type: 'image-job' },
      onProgress: (percent) => {
        percents.push(percent)
      },
    })

    const id = worker.posted[0]?.id
    const reply = { id, width: 1, height: 1, ext: 'png', hasAlpha: false, data: new ArrayBuffer(0) }

    worker.emit({ type: 'progress', id, percent: 25 })
    worker.emit({ type: 'progress', id, percent: 75 })
    worker.emit({ type: 'image', ...reply })

    await expect(pending).resolves.toMatchObject({ width: 1, height: 1 })
    expect(percents).toEqual([25, 75])
  })

  it('rejects a run that passes the deadline and terminates the worker', async () => {
    vi.useFakeTimers()

    const worker = new FakeWorker()

    const client = createInferClient({
      spawn: () => {
        return worker
      },
      tool: 'test',
      modelPath: '/m.onnx',
    })

    const run = client.run(input)
    const rejected = expect(run).rejects.toThrow('The test engine did not answer in time')

    await vi.advanceTimersByTimeAsync(INFER_DEADLINE_MS)
    await rejected

    expect(worker.terminated).toBe(true)
  })

  it('terminates the child and drops the result when the caller aborts', async () => {
    const worker = new FakeWorker()

    const client = createInferClient({
      spawn: () => {
        return worker
      },
      tool: 'test',
      modelPath: '/m.onnx',
    })

    const controller = new AbortController()
    const run = client.run(input, controller.signal)

    controller.abort()

    await expect(run).rejects.toThrow('The test run was cancelled')
    expect(worker.posted).toHaveLength(1)
    expect(worker.terminated).toBe(true)

    worker.emit(result)
  })
})

describe('infer client abort', () => {
  it('rejects an abort in under 100 ms and kills the child', async () => {
    const worker = new FakeWorker()

    const client = createInferClient({
      spawn: () => {
        return worker
      },
      tool: 'test',
      modelPath: '/m.onnx',
    })

    const controller = new AbortController()
    const started = performance.now()
    const run = client.run(input, controller.signal)
    const rejected = expect(run).rejects.toThrow('The test run was cancelled')

    controller.abort()
    await rejected

    expect(performance.now() - started).toBeLessThan(100)
    expect(worker.terminated).toBe(true)
  })

  it('sends a custom request and resolves with the raw reply', async () => {
    const worker = new FakeWorker()

    const client = createInferClient({
      spawn: () => {
        return worker
      },
      tool: 'test',
      modelPath: '/m.onnx',
    })

    const request = client.request({ message: { type: 'describe', width: 5, height: 7 } })

    expect(worker.posted[0]).toMatchObject({
      type: 'describe',
      width: 5,
      height: 7,
      id: 0,
      idleMs: MODEL_POOL_IDLE_MS,
    })

    worker.emit({ type: 'meta', id: 0, width: 5, height: 7 })

    await expect(request).resolves.toMatchObject({ type: 'meta', width: 5, height: 7 })
  })
})
