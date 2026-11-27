import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { modelsRoot, removeTree } from './store'

const MODEL_TEMP_NAME = /^\..+\.tmp-[0-9a-f-]{36}$/
const MODEL_BACKUP_NAME = /^\.(.+)\.old-[0-9a-f-]{36}$/
const MODEL_PART_NAME = /\.part$/

/**
 * A model download leaves a part file, extraction a temp dir and a swap a backup.
 * A backup goes only after its target was adopted, so a crash mid-swap keeps its copy.
 */
export async function sweepModels(): Promise<number> {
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
