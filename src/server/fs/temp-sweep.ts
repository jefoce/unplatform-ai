import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { UPLOAD_CLEANUP_MS } from '@/core/constants'

import {
  COMPAT_DIR,
  DATA_DIR,
  EDITS_DIR,
  IMAGES_DIR,
  isTempName,
  STORAGE_ROOT,
  STORAGE_TMP_DIR,
  THUMBS_DIR,
  TOOLS_DIR,
  UPLOADS_DIR,
  VIDEOS_DIR,
} from '../paths'
import { removeStaleTempDir } from './temp-dir'

/**
 * Masks share one flat folder, like the files written by the mask route.
 */
export const MASKS_DIR = path.join(STORAGE_ROOT, 'masks')

export const SWEEP_DIRS = [
  VIDEOS_DIR,
  IMAGES_DIR,
  UPLOADS_DIR,
  STORAGE_TMP_DIR,
  DATA_DIR,
  path.join(DATA_DIR, 'endpoint-models'),
  THUMBS_DIR,
  COMPAT_DIR,
  TOOLS_DIR,
  MASKS_DIR,
]

/**
 * Deletes files a killed write left behind. Runs once at boot, before any job starts.
 */
export async function sweepInterruptedTemps(): Promise<number> {
  let removed = 0

  for (const dir of SWEEP_DIRS) {
    removed += await removeTemps(dir, dir === STORAGE_TMP_DIR)
  }

  return removed + (await sweepEditStacks())
}

/**
 * Edit stacks keep their temp files inside one folder per record.
 */
async function sweepEditStacks(): Promise<number> {
  let removed = await removeTemps(EDITS_DIR)

  const entries = await fs.readdir(EDITS_DIR, { withFileTypes: true }).catch(() => {
    return []
  })

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue
    }

    removed += await removeTemps(path.join(EDITS_DIR, entry.name))
  }

  return removed
}

async function removeTemps(dir: string, shouldReapDirs = false): Promise<number> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => {
    return []
  })

  const cutoff = Date.now() - UPLOAD_CLEANUP_MS

  let removed = 0

  for (const entry of entries) {
    const target = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      if (shouldReapDirs && (await removeStaleTempDir(target, cutoff))) {
        removed += 1
      }

      continue
    }

    if (entry.isFile() && isTempName(entry.name)) {
      removed += await removeTempFile(target)
    }
  }

  return removed
}

async function removeTempFile(target: string): Promise<number> {
  try {
    const stats = await fs.lstat(target)

    if (!stats.isFile()) {
      return 0
    }

    await fs.unlink(target)

    return 1
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      console.warn(`[unplatform-ai] temp cleanup failed for ${path.basename(target)}`, error)
    }

    return 0
  }
}
