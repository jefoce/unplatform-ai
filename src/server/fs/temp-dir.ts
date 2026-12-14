import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import { isOneOf } from '@/core/guards'

const TEMP_DIR_RETRIES = 5
const TEMP_DIR_RETRY_DELAY_MS = 100
const TEMP_DIR_BUSY_CODES = ['EBUSY', 'EMFILE', 'ENFILE', 'ENOTEMPTY', 'EPERM'] as const

function errorCodeOf(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException).code
}

/**
 * Removes one temp directory and everything in it.
 * A busy tree is retried, a failed cleanup never fails its run.
 */
export async function removeTempDir(target: string): Promise<void> {
  for (let attempt = 0; attempt <= TEMP_DIR_RETRIES; attempt += 1) {
    try {
      await fs.rm(target, { recursive: true, force: true })

      return
    } catch (error) {
      if (errorCodeOf(error) === 'ENOENT') {
        return
      }

      if (attempt === TEMP_DIR_RETRIES || !isOneOf(TEMP_DIR_BUSY_CODES, errorCodeOf(error))) {
        console.warn(`[unplatform-ai] temp cleanup failed for ${path.basename(target)}`, error)

        return
      }

      await delay(TEMP_DIR_RETRY_DELAY_MS)
    }
  }
}

/**
 * Removes a temp directory older than the cutoff.
 * Returns true when it was removed.
 */
export async function removeStaleTempDir(target: string, cutoff: number): Promise<boolean> {
  try {
    const stats = await fs.lstat(target)

    if (stats.mtimeMs >= cutoff) {
      return false
    }

    await removeTempDir(target)

    return true
  } catch (error) {
    if (errorCodeOf(error) !== 'ENOENT') {
      console.warn(`[unplatform-ai] temp cleanup failed for ${path.basename(target)}`, error)
    }

    return false
  }
}
