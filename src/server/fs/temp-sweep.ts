import 'server-only'

import type { Dirent } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { UPLOAD_CLEANUP_MS } from '@/core/constants'
import { EDIT_STACK_FILE_NAME } from '@/core/edits/edit-stack-types'
import { type EditStack, EditStackSchema } from '@/core/schemas/edit-stack'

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
import { isOwnedName, readJsonStrict, removeOwnedFile } from './json-file'
import { isUuid } from './media-ref'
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

/** Records whose unused edit files stay, because something may still point at them. */
export type KeptEdits = ReadonlySet<string> | 'all'

const NO_EDITS: KeptEdits = new Set()

/**
 * Deletes files a killed write left behind. Runs once at boot, before any job starts.
 */
export async function sweepInterruptedTemps(keptEdits = NO_EDITS): Promise<number> {
  let removed = 0

  for (const dir of SWEEP_DIRS) {
    removed += await removeTemps(dir, dir === STORAGE_TMP_DIR)
  }

  return removed + (await sweepEditStacks(keptEdits))
}

/**
 * Edit stacks keep their temp files inside one folder per record.
 */
async function sweepEditStacks(keptEdits: KeptEdits): Promise<number> {
  let removed = await removeTemps(EDITS_DIR)

  const entries = await fs.readdir(EDITS_DIR, { withFileTypes: true }).catch(() => {
    return []
  })

  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue
    }

    removed += await removeTemps(path.join(EDITS_DIR, entry.name))

    if (keptEdits === 'all' || keptEdits.has(entry.name)) {
      continue
    }

    removed += await removeUnreferencedEditFiles(entry.name, path.join(EDITS_DIR, entry.name))
  }

  return removed
}

/**
 * Removes an edit file written just before the stack entry that never landed.
 * A stack file that can not be read or parsed is left alone, so a bad read never deletes media.
 */
async function removeUnreferencedEditFiles(recordId: string, dir: string): Promise<number> {
  if (!isUuid(recordId)) {
    return 0
  }

  const kept = await editFilesInUse(dir)

  if (isNil(kept)) {
    return 0
  }

  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => {
    return []
  })

  let removed = 0

  for (const entry of entries) {
    if (!isOrphanEditEntry(entry, kept)) {
      continue
    }

    await removeOwnedFile(path.join(dir, entry.name))
    removed += 1
  }

  return removed
}

/**
 * Names the stack references, or null when nobody can tell. Only a list that is missing for
 * sure makes its files orphans.
 */
async function editFilesInUse(dir: string): Promise<Set<string> | null> {
  let stack: EditStack | null

  try {
    stack = await readJsonStrict(path.join(dir, EDIT_STACK_FILE_NAME), EditStackSchema)
  } catch {
    return null
  }

  const kept = new Set<string>()

  for (const version of stack?.versions ?? []) {
    kept.add(path.basename(version.file))
    kept.add(path.basename(version.sound?.original ?? version.file))

    for (const mask of version.masks ?? []) {
      kept.add(path.basename(mask))
    }
  }

  return kept
}

function isOrphanEditEntry(entry: Dirent, kept: Set<string>): boolean {
  if (!entry.isFile() || entry.name === EDIT_STACK_FILE_NAME) {
    return false
  }

  return !kept.has(entry.name) && isOwnedName(entry.name)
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
