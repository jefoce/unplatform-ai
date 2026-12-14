import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

/**
 * Removes one temp directory and everything in it.
 * Never follows a symlink out of the tree.
 */
export async function removeTempDir(target: string): Promise<void> {
  // Windows keeps a file locked until its handle closes, so retry the unlink.
  await fs.rm(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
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
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn(`[unplatform-ai] temp cleanup failed for ${path.basename(target)}`, error)
    }

    return false
  }
}
