import 'server-only'

import { type ChildProcess, fork, type Serializable } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Transferable } from 'node:worker_threads'

import { isNil } from 'lodash-es'

import { ENGINE_START_STDERR_CHARS, ENGINE_START_STDERR_LINES } from '@/core/constants'
import { isRecord } from '@/core/guards'
import type { EngineDeviceSetting } from '@/core/settings/engine-device'

import { logToolEngine } from '../../tool-log'
import { engineRecordId } from './engine-context'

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
  isReady(): boolean
}

interface EngineProcessParams {
  child: ChildProcess
  tool: string
  recordId: string | undefined
}

class EngineProcess implements EngineWorker {
  readonly child: ChildProcess
  rssBytes = 0

  private readonly tool: string
  private readonly recordId: string | undefined
  private startupStderr = ''
  private ready = false
  private loggedStartFailure = false

  constructor(params: EngineProcessParams) {
    const { child, tool, recordId } = params

    this.child = child
    this.tool = tool
    this.recordId = recordId

    logToolEngine({ recordId, pid: child.pid, event: 'spawned' })

    child.stderr?.setEncoding('utf8')

    child.stderr?.on('data', (chunk: string) => {
      this.collectStderr(chunk)
    })

    child.stdout?.resume()

    child.on('message', (message: unknown) => {
      if (isReadyMessage(message)) {
        this.markReady()

        return
      }

      this.recordRss(message)
    })

    child.on('exit', (code: number | null) => {
      logToolEngine({ recordId: this.recordId, pid: this.child.pid, event: 'exited', code })
      this.logStartFailure(code)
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
    this.child.on('message', (message: unknown) => {
      if (isReadyMessage(message)) {
        return
      }

      listener(message)
    })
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

  isReady(): boolean {
    return this.ready
  }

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
    logToolEngine({ recordId: this.recordId, pid: this.child.pid, event: 'killed' })

    // 'close' follows 'exit' and the IPC channel drain, so no message buffer outlives the worker.
    await closed
    this.child.removeAllListeners()
  }

  private collectStderr(chunk: string): void {
    if (this.ready) {
      process.stderr.write(chunk)

      return
    }

    if (this.startupStderr.length >= ENGINE_START_STDERR_CHARS) {
      return
    }

    const room = ENGINE_START_STDERR_CHARS - this.startupStderr.length

    this.startupStderr += chunk.slice(0, room)
  }

  private markReady(): void {
    if (this.ready) {
      return
    }

    this.ready = true

    if (this.startupStderr.length > 0) {
      process.stderr.write(this.startupStderr)
      this.startupStderr = ''
    }
  }

  private logStartFailure(code: number | null): void {
    if (this.ready || this.loggedStartFailure || code === 0) {
      return
    }

    this.loggedStartFailure = true

    const record = this.recordId ?? 'unknown'

    const lines = this.startupStderr
      .split(/\r?\n/)
      .filter((line) => {
        return line.trim().length > 0
      })
      .slice(0, ENGINE_START_STDERR_LINES)

    console.error(
      `[unplatform-ai] ${this.tool} engine failed to start (exit ${code}, record ${record})`,
    )

    for (const line of lines) {
      console.error(`  ${line}`)
    }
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

let engineDeviceOverride: EngineDeviceSetting | null = null

/**
 * Global manual device choice. Every engine worker takes it over the manifest.
 */
export function setEngineDeviceOverride(setting: EngineDeviceSetting | null): void {
  if (isNil(setting) || setting.device === 'auto') {
    engineDeviceOverride = null

    return
  }

  engineDeviceOverride = setting
}

const ENGINE_DIR = 'engines'
const ENGINE_FILE = 'session-worker.mjs'

/**
 * Worker entry for a tool. A built server keeps copies under engines/ beside server.js.
 * Dev and tests fall back to the source file next to this module.
 */
export function engineEntry(tool: string): string {
  const built = path.resolve(process.cwd(), ENGINE_DIR, tool, ENGINE_FILE)

  if (existsSync(built)) {
    return built
  }

  const source = path.dirname(fileURLToPath(import.meta.url))

  return path.resolve(source, '..', tool, ENGINE_FILE)
}

interface EngineExitParams {
  tool: string
  isReady: boolean
  code: number | null
}

/**
 * User-facing reason for an engine process that exited.
 * A start failure hides the exit code, a later crash keeps it.
 */
export function exitError(params: EngineExitParams): Error {
  const { tool, isReady, code } = params

  if (isReady) {
    return new Error(`The ${tool} worker exited with code ${code}`)
  }

  return new Error(`The ${tool} engine failed to start`)
}

function isReadyMessage(message: unknown): boolean {
  return isRecord(message) && message.type === 'ready'
}

/**
 * Forks the worker entry as an engine process with advanced IPC,
 * so ArrayBuffers cross without base64.
 */
export function spawnEngine(entry: string, recordId?: string): EngineWorker {
  const tool = path.basename(path.dirname(entry))

  let env = process.env

  if (!isNil(engineDeviceOverride)) {
    env = { ...process.env, UNPLATFORM_ENGINE_DEVICE: JSON.stringify(engineDeviceOverride) }
  }

  const child = fork(entry, [], { serialization: 'advanced', silent: true, env })

  return new EngineProcess({ child, tool, recordId: recordId ?? engineRecordId() })
}
