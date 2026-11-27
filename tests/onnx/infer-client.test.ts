import { afterEach, describe, expect, it, vi } from 'vitest'

import { INFER_DEADLINE_MS } from '@/core/constants'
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

afterEach(() => {
  vi.useRealTimers()
})

describe('infer client', () => {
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

  it('rejects a pending run when the caller aborts', async () => {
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
  })
})
