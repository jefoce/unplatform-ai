// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface FakeReply {
  ok: boolean
  id: number
  error?: string
  mask?: ArrayBuffer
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

  answer(): void {
    const calls = this.postMessage.mock.calls
    const posted = calls[calls.length - 1]?.[0] as { id: number } | undefined

    if (posted === undefined) {
      return
    }

    this.emit('message', { ok: true, id: posted.id, mask: new ArrayBuffer(16) })
  }
}

const PARAMS = {
  operation: 'grow' as const,
  mask: new Uint8Array(16),
  width: 4,
  height: 4,
  px: 1,
}

function nextId(): number {
  const worker = FakeWorkerClass.instances[FakeWorkerClass.instances.length - 1]
  const calls = worker?.postMessage.mock.calls ?? []
  const posted = calls[calls.length - 1]?.[0] as { id: number } | undefined

  return posted?.id ?? 0
}

async function loadModule() {
  return import('@/features/tools/mask/mask-op-worker')
}

beforeEach(() => {
  vi.resetModules()
  FakeWorkerClass.instances = []
  vi.stubGlobal('Worker', FakeWorkerClass)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('mask worker lifetime', () => {
  it('creates one worker across three mask editor operations', async () => {
    const { runHeavyMaskOperation } = await loadModule()

    for (let index = 0; index < 3; index += 1) {
      const run = runHeavyMaskOperation(PARAMS)

      FakeWorkerClass.instances[0]?.answer()

      await expect(run).resolves.toBeInstanceOf(Uint8Array)
    }

    expect(FakeWorkerClass.instances).toHaveLength(1)
  })

  it('stops fetching the worker script after a second failure', async () => {
    const { runHeavyMaskOperation } = await loadModule()

    const first = runHeavyMaskOperation(PARAMS)

    FakeWorkerClass.instances[0]?.emit('error', { ok: false, id: 0, error: 'load failed' })

    await expect(first).rejects.toThrow('mask worker failed')

    const second = runHeavyMaskOperation(PARAMS)

    FakeWorkerClass.instances[1]?.emit('error', { ok: false, id: nextId(), error: 'load failed' })

    await expect(second).rejects.toThrow('mask worker failed')

    const third = runHeavyMaskOperation(PARAMS)

    FakeWorkerClass.instances[FakeWorkerClass.instances.length - 1]?.answer()

    await expect(third).resolves.toBeInstanceOf(Uint8Array)
    expect(FakeWorkerClass.instances).toHaveLength(2)
  })
})
