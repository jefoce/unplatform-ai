import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { HttpError } from '../errors'

interface RemoveTreeParams {
  root: string
  dir: string
}

/**
 * Removes a directory under one owned root without a recursive rm.
 * Symlinks are unlinked, never followed.
 */
export async function removeTreeIn(params: RemoveTreeParams): Promise<void> {
  const { root, dir } = params

  assertInsideRoot({ root, dir })

  const entries = await fs.readdir(dir, { withFileTypes: true }).catch((error: unknown) => {
    if (isMissing(error)) {
      return []
    }

    throw error
  })

  for (const entry of entries) {
    const full = path.join(dir, entry.name)

    if (entry.isDirectory() && !entry.isSymbolicLink()) {
      await removeTreeIn({ root, dir: full })
      continue
    }

    await fs.unlink(full).catch((error: unknown) => {
      if (!isMissing(error)) {
        throw error
      }
    })
  }

  await fs.rmdir(dir).catch((error: unknown) => {
    if (!isMissing(error)) {
      throw error
    }
  })
}

function assertInsideRoot(params: RemoveTreeParams): void {
  const { root, dir } = params
  const relative = path.relative(root, dir)

  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new HttpError(500, 'Path left the storage folder')
  }
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}
