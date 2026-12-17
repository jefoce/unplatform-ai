import 'server-only'

import { existsSync } from 'node:fs'
import os from 'node:os'

import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'

import { readPriorityMode } from './priority-mode.mjs'

export type PrioritySetter = (pid: number, priority: number) => void

export type EnginePriorityMode = 'normal' | 'below'

interface SpawnPlan {
  command: string
  args: string[]
  isWrapped: boolean
}

interface SpawnPlanParams {
  command: string
  args: string[]
  platform?: NodeJS.Platform
  mode?: EnginePriorityMode
  nicePath?: string | null
}

const BELOW_NORMAL = os.constants.priority.PRIORITY_BELOW_NORMAL

/**
 * Test-only priority mode from the environment. Off unless E2E is set.
 * Lets a comparison run keep normal priority.
 */
export function priorityModeFromEnv(
  env: Record<string, string | undefined> = process.env,
): EnginePriorityMode {
  return readPriorityMode(env)
}

/**
 * Absolute nice binary on POSIX. Null on Windows where nice does not exist.
 */
export function niceBinary(
  platform: NodeJS.Platform = process.platform,
  fileExists: (file: string) => boolean = existsSync,
): string | null {
  if (platform === 'win32') {
    return null
  }

  for (const candidate of ['/usr/bin/nice', '/bin/nice']) {
    // The paths are fixed. Keep Turbopack from tracing the whole project for this probe.
    if (fileExists(/* turbopackIgnore: true */ candidate)) {
      return candidate
    }
  }

  return null
}

/**
 * Wraps a command with nice so its threads start below normal priority on POSIX.
 * Normal mode, Windows and a missing nice binary spawn the command directly.
 */
export function niceSpawnPlan(params: SpawnPlanParams): SpawnPlan {
  const {
    command,
    args,
    platform = process.platform,
    mode = priorityModeFromEnv(),
    nicePath = niceBinary(platform),
  } = params

  if (mode === 'normal' || platform === 'win32' || isNil(nicePath)) {
    return { command, args, isWrapped: false }
  }

  return {
    command: nicePath,
    args: ['-n', String(BELOW_NORMAL), command, ...args],
    isWrapped: true,
  }
}

interface LowerProcessPriorityParams {
  pid: number | undefined
  setPriority?: PrioritySetter
  label?: string
}

/**
 * Lowers one process below normal priority, or logs why the OS refused it.
 * Returns false when normal mode is forced or the pid is invalid.
 */
export function lowerProcessPriority(params: LowerProcessPriorityParams): boolean {
  const { pid, setPriority = os.setPriority, label = 'process' } = params

  if (priorityModeFromEnv() === 'normal') {
    return false
  }

  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) {
    return false
  }

  try {
    setPriority(pid, BELOW_NORMAL)

    return true
  } catch (error) {
    // Normal priority is still correct, the run just shares the CPU more.
    console.warn(
      `[unplatform-ai] ${label} ${String(pid)} keeps normal priority: ${messageOf(error)}`,
    )

    return false
  }
}

/**
 * Drops an engine child below normal priority so the web view keeps frames.
 * Returns false when the pid is invalid or the OS refused the change.
 */
export function lowerEnginePriority(
  pid: number | undefined,
  setPriority: PrioritySetter = os.setPriority,
): boolean {
  return lowerProcessPriority({ pid, setPriority, label: 'engine' })
}
