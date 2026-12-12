// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface FakeReply {
  ok: false
  id: number
  error: string
}

class FakeWorkerClass {
  static instances: FakeWorkerClass[] = []

  readonly terminate = vi.fn()
  readonly postMessage = vi.fn()
  private readonly listeners = new Map<string, (event: { data: FakeReply }) => void>()

  constructor() {
    FakeWorkerClass.instances.push(this)
  }

  addEventListener(type: string, callback: (event: { data: FakeReply }) => void): void {
    this.listeners.set(type, callback)
  }

  emit(type: string, data: FakeReply): void {
    this.listeners.get(type)?.({ data })
  }
}

async function loadModule() {
  return import('@/features/tools/mask/mask-op-worker')
}

const PARAMS = {
  operation: 'grow' as const,
  mask: new Uint8Array(16),
  width: 4,
  height: 4,
  px: 1,
}

beforeEach(() => {
  vi.resetModules()
  FakeWorkerClass.instances = []
  vi.stubGlobal('Worker', FakeWorkerClass)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('mask operation worker', () => {
  it('terminates a dead worker and sends later strokes to a fresh one', async () => {
    const { runHeavyMaskOperation } = await loadModule()

    const first = runHeavyMaskOperation(PARAMS)
    const dead = FakeWorkerClass.instances[0]

    expect(dead).toBeDefined()

    dead?.emit('error', { ok: false, id: 0, error: 'worker crashed' })

    await expect(first).rejects.toThrow('mask worker failed')
    expect(dead?.terminate).toHaveBeenCalledTimes(1)

    const second = runHeavyMaskOperation(PARAMS)
    const fresh = FakeWorkerClass.instances[1]
    const posted = fresh?.postMessage.mock.calls[0]?.[0] as { id: number } | undefined

    expect(fresh).toBeDefined()
    expect(fresh).not.toBe(dead)
    expect(posted?.id).toBeDefined()

    fresh?.emit('message', { ok: false, id: posted?.id ?? 0, error: 'rejected' })

    await expect(second).rejects.toThrow('rejected')
  })
})
