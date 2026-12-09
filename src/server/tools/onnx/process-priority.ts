import 'server-only'

import os from 'node:os'

import { messageOf } from '@/core/errors'

export type PrioritySetter = (pid: number, priority: number) => void

export type EnginePriorityMode = 'normal' | 'below'

const BELOW_NORMAL = os.constants.priority.PRIORITY_BELOW_NORMAL

/**
 * Test-only priority mode from the environment. Off unless E2E is set.
 * Records the pre-R30 normal priority so the two can be compared.
 */
export function priorityModeFromEnv(
  env: Record<string, string | undefined> = process.env,
): EnginePriorityMode {
  if (env.E2E === '1' && env.E2E_ENGINE_PRIORITY === 'normal') {
    return 'normal'
  }

  return 'below'
}

/**
 * Drops an engine child below normal priority so the web view keeps frames.
 * Returns false when the pid is invalid or the OS refused the change.
 */
export function lowerEnginePriority(
  pid: number | undefined,
  setPriority: PrioritySetter = os.setPriority,
): boolean {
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
    console.warn(`[unplatform-ai] engine ${String(pid)} keeps normal priority: ${messageOf(error)}`)

    return false
  }
}
