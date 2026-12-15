import 'server-only'

import { readdirSync } from 'node:fs'
import os from 'node:os'

import { isNil } from 'lodash-es'

import { TOOL_BACKGROUND_PRIORITY_WATCH_MS } from '@/core/constants'

import {
  type EnginePriorityMode,
  priorityModeFromEnv,
  type PrioritySetter,
} from '../tools/onnx/process-priority'

const BELOW_NORMAL = os.constants.priority.PRIORITY_BELOW_NORMAL

type IntervalId = ReturnType<typeof setInterval>

interface LowerBackgroundThreadsParams {
  platform?: NodeJS.Platform
  mainPid?: number
  readTaskIds?: () => string[]
  setPriority?: PrioritySetter
}

interface ToolPriorityOptions extends LowerBackgroundThreadsParams {
  mode?: EnginePriorityMode
  getPriority?: (pid: number) => number
  watchMs?: number
}

interface LowerBackgroundOptions {
  platform: NodeJS.Platform
  mainPid: number
  readTaskIds: () => string[]
  setPriority: PrioritySetter
}

interface ResolvedPriorityOptions extends LowerBackgroundOptions {
  getPriority: (pid: number) => number
  watchMs: number
}

function defaultTaskIds(): string[] {
  return readdirSync('/proc/self/task')
}

function safeTaskIds(readTaskIds: () => string[]): string[] {
  try {
    return readTaskIds()
  } catch {
    return []
  }
}

function parseTaskId(value: string): number | null {
  const tid = Number(value)

  if (!Number.isInteger(tid) || tid <= 0) {
    return null
  }

  return tid
}

function lowerThread(tid: number, setPriority: PrioritySetter): boolean {
  try {
    setPriority(tid, BELOW_NORMAL)

    return true
  } catch {
    // The thread keeps its inherited priority.
    return false
  }
}

function resolveLowerOptions(params: LowerBackgroundThreadsParams): LowerBackgroundOptions {
  const {
    platform = process.platform,
    mainPid = process.pid,
    readTaskIds = defaultTaskIds,
    setPriority = os.setPriority,
  } = params

  return { platform, mainPid, readTaskIds, setPriority }
}

/**
 * Lowers every Linux thread except the main event loop thread.
 * Sharp and V8 pools stay below normal while API requests keep the main thread.
 */
export function lowerBackgroundThreads(params: LowerBackgroundThreadsParams = {}): number {
  const options = resolveLowerOptions(params)

  if (options.platform !== 'linux') {
    return 0
  }

  let lowered = 0

  for (const taskId of safeTaskIds(options.readTaskIds)) {
    const tid = parseTaskId(taskId)

    if (isNil(tid) || tid === options.mainPid) {
      continue
    }

    if (lowerThread(tid, options.setPriority)) {
      lowered += 1
    }
  }

  return lowered
}

function resolveOptions(options: ToolPriorityOptions): ResolvedPriorityOptions {
  const { getPriority = os.getPriority, watchMs = TOOL_BACKGROUND_PRIORITY_WATCH_MS } = options

  return { ...resolveLowerOptions(options), getPriority, watchMs }
}

async function withLinuxThreadPriority<T>(
  task: () => Promise<T>,
  options: ResolvedPriorityOptions,
): Promise<T> {
  const watch = () => {
    lowerBackgroundThreads(options)
  }

  watch()

  let timer: IntervalId | null = null

  if (options.watchMs > 0) {
    timer = setInterval(watch, options.watchMs)
  }

  try {
    return await task()
  } finally {
    if (!isNil(timer)) {
      clearInterval(timer)
    }

    watch()
  }
}

async function withProcessPriority<T>(
  task: () => Promise<T>,
  options: ResolvedPriorityOptions,
): Promise<T> {
  const { mainPid, getPriority, setPriority } = options

  let previous: number

  try {
    previous = getPriority(mainPid)
  } catch {
    return task()
  }

  try {
    setPriority(mainPid, BELOW_NORMAL)
  } catch {
    return task()
  }

  try {
    return await task()
  } finally {
    try {
      setPriority(mainPid, previous)
    } catch {
      // The process keeps the lowered priority for the rest of the session.
    }
  }
}

/**
 * Lowers the server while a local tool run works. Linux leaves the main
 * thread untouched. macOS and Windows lower the process and restore it after.
 */
export async function withToolBackgroundPriority<T>(
  task: () => Promise<T>,
  options: ToolPriorityOptions = {},
): Promise<T> {
  const mode = options.mode ?? priorityModeFromEnv()

  if (mode === 'normal') {
    return task()
  }

  const resolved = resolveOptions(options)

  if (resolved.platform === 'linux') {
    return withLinuxThreadPriority(task, resolved)
  }

  return withProcessPriority(task, resolved)
}
