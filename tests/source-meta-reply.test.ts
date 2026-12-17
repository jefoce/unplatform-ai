import type * as NodeChildProcess from 'node:child_process'
import { EventEmitter } from 'node:events'

import { afterEach, describe, expect, it, vi } from 'vitest'

const forkMock = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof NodeChildProcess>()

  return { ...actual, fork: forkMock }
})

class FakeChild extends EventEmitter {
  kill = vi.fn()
  send = vi.fn()
}

describe('source metadata reply', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('fails the probe on a malformed reply', async () => {
    const child = new FakeChild()

    forkMock.mockReturnValue(child)

    const { probeSourceMeta } = await import('@/server/tools/onnx/source-meta')
    const probe = probeSourceMeta('/missing/image.png')

    child.emit('message', { type: 'source-meta', width: 'wide', height: 16, hasAlpha: false })

    await expect(probe).rejects.toThrow('malformed reply')
  })
})
