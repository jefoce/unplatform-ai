import 'server-only'

import type { Dirent } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import type { ZodType } from 'zod'

import { EDIT_STACK_FILE_NAME } from '@/core/edits/edit-stack-types'
import type { StorageCacheEntry, StorageScan, StorageSection } from '@/core/models/model-types'
import { EditStackSchema } from '@/core/schemas/edit-stack'
import { GenerationRecordSchema } from '@/core/schemas/generation-record'
import { ImageRecordSchema } from '@/core/schemas/image-record'
import { ToolRecordSchema } from '@/core/schemas/tool-record'
import { UploadItemSchema } from '@/core/schemas/upload-item'

import { readJson } from '../fs/json-file'
import { isUuid } from '../fs/media-ref'
import { listRecordFileNames } from '../fs/record-files'
import { modelsRoot } from '../models/store'
import {
  CACHE_DIR,
  EDITS_DIR,
  ENGINES_DIR,
  IMAGES_DIR,
  TOOLS_DIR,
  UPLOADS_DIR,
  VIDEOS_DIR,
} from '../paths'

interface UnreadableCounts {
  images: number
  videos: number
  tools: number
  uploads: number
  editStacks: number
}

/**
 * Read-only byte totals for the model manager.
 * Symlinks are skipped so a scan never leaves the storage root.
 */
export async function scanStorage(): Promise<StorageScan> {
  const [models, edits, engines, cacheEntries, unreadable] = await Promise.all([
    scanDir(modelsRoot()),
    scanDir(EDITS_DIR),
    scanEngines(),
    scanCaches(),
    countUnreadableRecords(),
  ])

  return {
    models,
    edits,
    caches: sumSections(cacheEntries),
    engines,
    cacheEntries,
    unreadableRecords: totalUnreadable(unreadable),
    unreadableImages: unreadable.images,
    unreadableVideos: unreadable.videos,
    unreadableTools: unreadable.tools,
    unreadableUploads: unreadable.uploads,
    unreadableEditStacks: unreadable.editStacks,
  }
}

function totalUnreadable(counts: UnreadableCounts): number {
  return counts.images + counts.videos + counts.tools + counts.uploads + counts.editStacks
}

async function countUnreadableRecords(): Promise<UnreadableCounts> {
  const [videos, images, tools, uploads, editStacks] = await Promise.all([
    countUnreadableInDir(VIDEOS_DIR, GenerationRecordSchema),
    countUnreadableInDir(IMAGES_DIR, ImageRecordSchema),
    countUnreadableInDir(TOOLS_DIR, ToolRecordSchema),
    countUnreadableInDir(UPLOADS_DIR, UploadItemSchema),
    countUnreadableEditStacks(),
  ])

  return { images, videos, tools, uploads, editStacks }
}

function unreadableCount(parsed: unknown): number {
  if (isNil(parsed)) {
    return 1
  }

  return 0
}

async function countUnreadableInDir<T>(dir: string, schema: ZodType<T>): Promise<number> {
  const names = await listRecordFileNames(dir)

  const results: number[] = await Promise.all(
    names.map(async (name): Promise<number> => {
      const parsed = await readJson(path.join(dir, name), schema)

      return unreadableCount(parsed)
    }),
  )

  return results.reduce((sum, count) => {
    return sum + count
  }, 0)
}

async function countUnreadableEditStacks(): Promise<number> {
  const entries = await readDir(EDITS_DIR)

  const dirs = entries.filter((entry) => {
    return entry.isDirectory() && !entry.isSymbolicLink() && isUuid(entry.name)
  })

  const results: number[] = await Promise.all(
    dirs.map(async (entry): Promise<number> => {
      const file = path.join(EDITS_DIR, entry.name, EDIT_STACK_FILE_NAME)

      const isPresent = await fs.stat(file).then(
        () => {
          return true
        },
        (error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT') {
            return false
          }

          throw error
        },
      )

      if (!isPresent) {
        return 0
      }

      const parsed = await readJson(file, EditStackSchema)

      return unreadableCount(parsed)
    }),
  )

  return results.reduce((sum, count) => {
    return sum + count
  }, 0)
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

async function scanEngines(): Promise<StorageSection> {
  const ids = await readDir(ENGINES_DIR)
  let files = 0
  let bytes = 0

  for (const id of ids) {
    if (!id.isDirectory() || id.isSymbolicLink() || id.name.startsWith('.')) {
      continue
    }

    const versions = await readDir(path.join(ENGINES_DIR, id.name))

    for (const version of versions) {
      if (!version.isDirectory() || version.isSymbolicLink() || version.name.startsWith('.')) {
        continue
      }

      const section = await scanDir(path.join(ENGINES_DIR, id.name, version.name))

      files += section.files
      bytes += section.bytes
    }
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
