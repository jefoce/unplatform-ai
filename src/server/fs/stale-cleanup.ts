import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { UPLOAD_CLEANUP_MS } from '@/core/constants'

import { IMAGES_DIR, isTempName, STORAGE_TMP_DIR, UPLOADS_DIR, VIDEOS_DIR } from '../paths'
import { removeStaleTempDir } from './temp-dir'

interface CleanupResult {
  removed: number
}

/**
 * Deletes stale `*.part` and temp files.
 * Reaps stale temp subdirectories. Skips symlinks.
 */
export async function cleanupStale(): Promise<CleanupResult> {
  const cutoff = Date.now() - UPLOAD_CLEANUP_MS

  const [videos, images, uploads, temps] = await Promise.all([
    removeStale({ dir: VIDEOS_DIR, cutoff }),
    removeStale({ dir: IMAGES_DIR, cutoff }),
    removeStale({ dir: UPLOADS_DIR, cutoff }),
    removeStale({ dir: STORAGE_TMP_DIR, cutoff, shouldReapDirs: true }),
  ])

  return { removed: videos + images + uploads + temps }
}

function logCleanupError(name: string, error: unknown): void {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
    console.warn(`[unplatform-ai] temp cleanup failed for ${name}`, error)
  }
}

interface RemoveStaleParams {
  dir: string
  cutoff: number
  shouldReapDirs?: boolean
}

function isStaleFile(name: string): boolean {
  return name.endsWith('.part') || isTempName(name)
}

async function removeStaleFile(target: string, cutoff: number): Promise<number> {
  try {
    const stats = await fs.lstat(target)

    if (stats.mtimeMs >= cutoff) {
      return 0
    }

    await fs.unlink(target)

    return 1
  } catch (error) {
    logCleanupError(path.basename(target), error)

    return 0
  }
}

async function removeStale(params: RemoveStaleParams): Promise<number> {
  const { dir, cutoff, shouldReapDirs = false } = params

  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => {
    return []
  })

  let removed = 0

  for (const entry of entries) {
    const target = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      if (shouldReapDirs && (await removeStaleTempDir(target, cutoff))) {
        removed += 1
      }

      continue
    }

    if (entry.isFile() && isStaleFile(entry.name)) {
      removed += await removeStaleFile(target, cutoff)
    }
  }

  return removed
}
