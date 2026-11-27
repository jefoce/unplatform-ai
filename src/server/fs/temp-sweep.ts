import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { modelsRoot, removeTree } from '../models/store'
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

const MODEL_TEMP_NAME = /^\..+\.tmp-[0-9a-f-]{36}$/
const MODEL_BACKUP_NAME = /^\.(.+)\.old-[0-9a-f-]{36}$/
const MODEL_PART_NAME = /\.part$/

/**
 * Deletes files a killed write left behind. Runs once at boot, before any job starts.
 */
export async function sweepInterruptedTemps(): Promise<number> {
  let removed = 0

  for (const dir of SWEEP_DIRS) {
    removed += await removeTemps(dir)
  }

  return removed + (await sweepEditStacks()) + (await sweepModels())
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

/**
 * A model download leaves a part file, extraction a temp dir and a swap a backup.
 * A backup goes only after its target was adopted, so a crash mid-swap keeps its copy.
 */
async function sweepModels(): Promise<number> {
  const root = modelsRoot()

  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => {
    return []
  })

  let removed = 0

  for (const entry of entries) {
    const full = path.join(root, entry.name)

    if (entry.isFile() && MODEL_PART_NAME.test(entry.name)) {
      removed += await removeModelEntry(full, () => {
        return fs.unlink(full)
      })

      continue
    }

    if (!entry.isDirectory() || entry.isSymbolicLink()) {
      continue
    }

    if (MODEL_TEMP_NAME.test(entry.name)) {
      removed += await removeModelEntry(full, () => {
        return removeTree(full)
      })

      continue
    }

    const backup = MODEL_BACKUP_NAME.exec(entry.name)

    if (!isNil(backup) && (await exists(path.join(root, backup[1] ?? '')))) {
      removed += await removeModelEntry(full, () => {
        return removeTree(full)
      })
    }
  }

  return removed
}

async function removeModelEntry(full: string, remove: () => Promise<void>): Promise<number> {
  try {
    await remove()

    return 1
  } catch (error) {
    console.warn(`[unplatform-ai] temp cleanup failed for ${full}`, error)

    return 0
  }
}

async function exists(file: string): Promise<boolean> {
  return fs.stat(file).then(
    () => {
      return true
    },
    () => {
      return false
    },
  )
}
