import 'server-only'

import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { engineExitText } from '@/core/tools/tool-errors'

import { HttpError } from '../../errors'
import { engineRecordId } from './engine-context'
import { engineSpawnEnv } from './engine-env'
import { EngineProcess, type EngineWorker } from './engine-process'
import { lowerEnginePriority, niceSpawnPlan } from './process-priority'

const ENGINE_DIR = 'engines'
const ENGINE_FILE = 'session-worker.mjs'

/**
 * Worker entry for a tool. A built server keeps copies under engines/ beside server.js.
 * Dev and tests fall back to the source file next to this module.
 */
export function engineModuleEntry(relative: string): string {
  const built = path.resolve(/*turbopackIgnore: true*/ process.cwd(), ENGINE_DIR, relative)

  if (existsSync(built)) {
    return built
  }

  return path.resolve(
    /*turbopackIgnore: true*/ path.dirname(fileURLToPath(import.meta.url)),
    '..',
    relative,
  )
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

/**
 * Spawns the worker entry as an engine process with advanced IPC,
 * so ArrayBuffers cross without base64. On POSIX it starts under nice so
 * every engine thread inherits the lowered priority before ONNX pools exist.
 */
export async function spawnEngine(entry: string, recordId?: string): Promise<EngineWorker> {
  const tool = path.basename(path.dirname(entry))
  const env = await engineSpawnEnv()

  const plan = niceSpawnPlan({
    command: process.execPath,
    args: [...process.execArgv, entry],
  })

  const child = spawn(plan.command, plan.args, {
    serialization: 'advanced',
    stdio: ['ipc', 'pipe', 'pipe'],
    env,
  })

  // Windows and the no-nice fallback lower the whole process after spawn.
  if (!plan.isWrapped) {
    lowerEnginePriority(child.pid)
  }

  return new EngineProcess({ child, tool, recordId: recordId ?? engineRecordId() })
}
