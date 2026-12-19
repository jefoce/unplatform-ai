import 'server-only'

import { type ChildProcess, type Serializable, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Transferable } from 'node:worker_threads'

import { isEmpty, isNil } from 'lodash-es'

import { ENGINE_START_STDERR_CHARS, ENGINE_START_STDERR_LINES } from '@/core/constants'
import { isRecord } from '@/core/guards'
import { engineExitText } from '@/core/tools/tool-errors'
import { readEngineDevice } from '@/server/settings/store'

import { HttpError } from '../../errors'
import { logToolEngine } from '../../tool-log'
import { engineRecordId } from './engine-context'
import { lowerEnginePriority, niceSpawnPlan } from './process-priority'

/**
 * ONNX Runtime logs a telemetry warning on every new session.
 * Disable it in the child env so one bootstrap warning stays one per boot.
 */
const ENGINE_TELEMETRY_ENV = { ORT_DISABLE_TELEMETRY: '1' } as const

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
  isTerminated?(): boolean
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
  private terminated = false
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

  /**
   * True as soon as terminate starts, before the exit event lands, so the pool
   * never hands out a child that can no longer answer.
   */
  isTerminated(): boolean {
    return this.terminated
  }

  async terminate(): Promise<void> {
    this.terminated = true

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

    if (!isEmpty(this.startupStderr)) {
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
        return !isEmpty(line.trim())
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

const ENGINE_DIR = 'engines'
const ENGINE_FILE = 'session-worker.mjs'

/**
 * Worker entry for a tool. A built server keeps copies under engines/ beside server.js.
 * Dev and tests fall back to the source file next to this module.
 */
export function engineModuleEntry(relative: string): string {
  const built = path.resolve(process.cwd(), ENGINE_DIR, relative)

  if (existsSync(built)) {
    return built
  }

  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', relative)
}

export function engineEntry(tool: string): string {
  return engineModuleEntry(path.join(tool, ENGINE_FILE))
}

interface EngineExitParams {
  isReady: boolean
}

/**
 * User-facing reason for an engine process that exited.
 * The exit code stays in the engine log, the text offers a next step.
 */
export function exitError(params: EngineExitParams): HttpError {
  return new HttpError(500, engineExitText(params))
}

function isReadyMessage(message: unknown): boolean {
  return isRecord(message) && message.type === 'ready'
}

/**
 * Environment for a new engine child.
 * The saved device setting is read here, and ONNX telemetry stays off.
 */
export function engineDeviceEnv(base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const setting = readEngineDevice()

  if (setting.device === 'auto') {
    return { ...base, ...ENGINE_TELEMETRY_ENV }
  }

  return {
    ...base,
    UNPLATFORM_ENGINE_DEVICE: JSON.stringify(setting),
    ...ENGINE_TELEMETRY_ENV,
  }
}

/**
 * Spawns the worker entry as an engine process with advanced IPC,
 * so ArrayBuffers cross without base64. On POSIX it starts under nice so
 * every engine thread inherits the lowered priority before ONNX pools exist.
 */
export function spawnEngine(entry: string, recordId?: string): EngineWorker {
  const tool = path.basename(path.dirname(entry))

  const plan = niceSpawnPlan({
    command: process.execPath,
    args: [...process.execArgv, entry],
  })

  const child = spawn(plan.command, plan.args, {
    serialization: 'advanced',
    stdio: ['ipc', 'pipe', 'pipe'],
    env: engineDeviceEnv(),
  })

  // Windows and the no-nice fallback lower the whole process after spawn.
  if (!plan.isWrapped) {
    lowerEnginePriority(child.pid)
  }

  return new EngineProcess({ child, tool, recordId: recordId ?? engineRecordId() })
}
