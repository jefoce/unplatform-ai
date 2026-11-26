import 'server-only'

import { type ChildProcess, fork, type Serializable } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type { Transferable } from 'node:worker_threads'

import { isNil } from 'lodash-es'

import { isRecord } from '@/core/guards'

/**
 * A pooled engine host. A child process, not a worker thread, so evicting a
 * model returns its memory to the OS.
 */
export interface EngineWorker {
  readonly pid: number | undefined
  readonly rssBytes: number
  postMessage(message: unknown, transfer?: readonly Transferable[]): void
  onMessage(listener: (message: unknown) => void): void
  onError(listener: (error: Error) => void): void
  onExit(listener: (code: number | null) => void): void
  onceExit(listener: (code: number | null) => void): void
  unref(): void
  terminate(): Promise<void>
}

class EngineProcess implements EngineWorker {
  readonly child: ChildProcess
  rssBytes = 0

  constructor(child: ChildProcess) {
    this.child = child

    child.on('message', (message: unknown) => {
      this.recordRss(message)
    })
  }

  get pid(): number | undefined {
    return this.child.pid
  }

  postMessage(message: unknown): void {
    if (!this.child.connected) {
      throw new Error('The engine process is not connected')
    }

    // Advanced IPC accepts undefined and buffers the Node type leaves out.
    this.child.send(message as Serializable)
  }

  onMessage(listener: (message: unknown) => void): void {
    this.child.on('message', listener)
  }

  onError(listener: (error: Error) => void): void {
    this.child.on('error', listener)
  }

  onExit(listener: (code: number | null) => void): void {
    this.child.on('exit', listener)
  }

  onceExit(listener: (code: number | null) => void): void {
    this.child.once('exit', listener)
  }

  /**
   * The IPC channel keeps the parent alive while a request is pending.
   * The child is killed by close or a parent shutdown, so this stays a no-op.
   */
  unref(): void {}

  async terminate(): Promise<void> {
    if (!isNil(this.child.exitCode) || !isNil(this.child.signalCode)) {
      return
    }

    const closed = new Promise<void>((resolve) => {
      this.child.once('close', () => {
        resolve()
      })
    })

    this.child.kill('SIGKILL')

    // 'close' follows 'exit' and the IPC channel drain, so no message buffer outlives the worker.
    await closed
    this.child.removeAllListeners()
  }

  private recordRss(message: unknown): void {
    if (!isRecord(message)) {
      return
    }

    const rss = message.rss

    if (typeof rss === 'number' && Number.isFinite(rss)) {
      this.rssBytes = Math.max(this.rssBytes, rss)
    }
  }
}

/**
 * Forks the worker entry as an engine process with advanced IPC,
 * so ArrayBuffers cross without base64.
 */
export function spawnEngine(entry: URL): EngineWorker {
  const child = fork(fileURLToPath(entry), [], { serialization: 'advanced' })

  return new EngineProcess(child)
}
