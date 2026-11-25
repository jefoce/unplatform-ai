import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import {
  COMPAT_DIR,
  DATA_DIR,
  DOWNLOADS_DIR,
  EDITS_DIR,
  IMAGES_DIR,
  isTempName,
  STORAGE_ROOT,
  STORAGE_TMP_DIR,
  THUMBS_DIR,
  TOOLS_DIR,
  UPLOADS_DIR,
} from '../paths'

/**
 * Masks share one flat folder, like the files written by the mask route.
 */
export const MASKS_DIR = path.join(STORAGE_ROOT, 'masks')

export const SWEEP_DIRS = [
  DOWNLOADS_DIR,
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
    removed += await removeTemps(dir)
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

async function removeTemps(dir: string): Promise<number> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => {
    return []
  })

  let removed = 0

  for (const entry of entries) {
    if (!entry.isFile() || !isTempName(entry.name)) {
      continue
    }

    const file = path.join(dir, entry.name)

    try {
      const stats = await fs.lstat(file)

      if (!stats.isFile()) {
        continue
      }

      await fs.unlink(file)
      removed += 1
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        console.warn(`[unplatform-ai] temp cleanup failed for ${entry.name}`, error)
      }
    }
  }

  return removed
}
