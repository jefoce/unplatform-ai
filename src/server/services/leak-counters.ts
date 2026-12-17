import 'server-only'

import fs from 'node:fs/promises'

import { countBy } from 'lodash-es'

export interface LeakCounters {
  fdCount: number | null
  resources: Record<string, number>
}

async function readFdCount(): Promise<number | null> {
  try {
    const entries = await fs.readdir('/proc/self/fd')

    return entries.length
  } catch {
    // macOS has no procfs, so the active resource count is the only signal there.
    return null
  }
}

/**
 * File descriptor and active resource counts for the leak e2e.
 * Only served while `E2E=1`.
 */
export async function readLeakCounters(): Promise<LeakCounters> {
  return {
    fdCount: await readFdCount(),
    resources: countBy(process.getActiveResourcesInfo()),
  }
}
