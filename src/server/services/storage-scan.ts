import 'server-only'

import type { Dirent } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'

import type { StorageCacheEntry, StorageScan, StorageSection } from '@/core/models/model-types'

import { modelsRoot } from '../models/store'
import { CACHE_DIR, EDITS_DIR } from '../paths'

/**
 * Read-only byte totals for the model manager.
 * Symlinks are skipped so a scan never leaves the storage root.
 */
export async function scanStorage(): Promise<StorageScan> {
  const [models, edits, cacheEntries] = await Promise.all([
    scanDir(modelsRoot()),
    scanDir(EDITS_DIR),
    scanCaches(),
  ])

  return {
    models,
    edits,
    caches: sumSections(cacheEntries),
    cacheEntries,
  }
}

async function scanCaches(): Promise<StorageCacheEntry[]> {
  const entries = await readDir(CACHE_DIR)

  const dirs = entries.filter((entry) => {
    return entry.isDirectory() && !entry.isSymbolicLink()
  })

  return Promise.all(
    dirs.map(async (entry) => {
      const section = await scanDir(path.join(CACHE_DIR, entry.name))

      return { name: entry.name, ...section }
    }),
  )
}

async function scanDir(dir: string): Promise<StorageSection> {
  const entries = await readDir(dir)
  let files = 0
  let bytes = 0

  for (const entry of entries) {
    if (entry.isSymbolicLink()) {
      continue
    }

    const full = path.join(dir, entry.name)

    if (entry.isDirectory()) {
      const nested = await scanDir(full)

      files += nested.files
      bytes += nested.bytes
      continue
    }

    if (!entry.isFile()) {
      continue
    }

    const stats = await fs.stat(full)

    files += 1
    bytes += stats.size
  }

  return { files, bytes }
}

function sumSections(entries: StorageCacheEntry[]): StorageSection {
  return entries.reduce<StorageSection>(
    (sum, entry) => {
      return { files: sum.files + entry.files, bytes: sum.bytes + entry.bytes }
    },
    { files: 0, bytes: 0 },
  )
}

async function readDir(dir: string): Promise<Dirent[]> {
  try {
    return await fs.readdir(dir, { withFileTypes: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return []
    }

    throw error
  }
}
