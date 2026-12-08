import 'server-only'

import os from 'node:os'

export type PrioritySetter = (pid: number, priority: number) => void

const BELOW_NORMAL = os.constants.priority.PRIORITY_BELOW_NORMAL

/**
 * Drops an engine child below normal priority so the web view keeps frames.
 * Returns false when the pid is invalid or the OS refused the change.
 */
export function lowerEnginePriority(
  pid: number | undefined,
  setPriority: PrioritySetter = os.setPriority,
): boolean {
  if (typeof pid !== 'number' || !Number.isInteger(pid) || pid <= 0) {
    return false
  }

  try {
    setPriority(pid, BELOW_NORMAL)

    return true
  } catch {
    // Normal priority is still correct, the run just shares the CPU more.
    return false
  }
}
