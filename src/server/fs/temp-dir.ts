import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

/**
 * Removes one temp directory and everything in it.
 * Never follows a symlink out of the tree.
 */
export async function removeTempDir(target: string): Promise<void> {
  const entries = await fs.readdir(target, { withFileTypes: true }).catch(() => {
    return []
  })

  for (const entry of entries) {
    const child = path.join(target, entry.name)

    if (entry.isDirectory()) {
      await removeTempDir(child)

      continue
    }

    await fs.unlink(child).catch(() => {
      return null
    })
  }

  await fs.rmdir(target).catch(() => {
    return null
  })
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
