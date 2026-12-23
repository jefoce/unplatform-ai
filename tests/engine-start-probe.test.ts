import { EventEmitter } from 'node:events'

import { describe, expect, it, vi } from 'vitest'

import { stopChildAndWait } from '../scripts/lib/engine-start.mjs'

function acceptKill(): boolean {
  return true
}

class FakeChild extends EventEmitter {
  exitCode: number | null = null
  signalCode: string | null = null

  kill = vi.fn(acceptKill)

  exitBySignal(signal: string): void {
    this.signalCode = signal
    this.emit('exit', null, signal)
  }
}

describe('stopChildAndWait', () => {
  it('resolves only after the child emits its exit event', async () => {
    const child = new FakeChild()
    const onStopped = vi.fn()
    const stopped = stopChildAndWait(child)

    void stopped.then(() => {
      onStopped()
    })

    expect(child.kill).toHaveBeenCalledWith('SIGKILL')

    await Promise.resolve()

    expect(onStopped).not.toHaveBeenCalled()

    child.exitBySignal('SIGKILL')

    await stopped

    expect(onStopped).toHaveBeenCalledTimes(1)
    expect(child.signalCode).toBe('SIGKILL')
  })

  it('resolves at once without killing an already exited child', async () => {
    const child = new FakeChild()

    child.exitCode = 0

    await stopChildAndWait(child)

    expect(child.kill).not.toHaveBeenCalled()
  })
})
