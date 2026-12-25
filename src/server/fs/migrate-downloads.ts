import 'server-only'

import { createHash } from 'node:crypto'
import { createReadStream, type Dirent } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { DATA_DIR, LEGACY_DOWNLOADS_DIR, STORAGE_ROOT, VIDEOS_DIR } from '../paths'
import { renamePath } from './atomic-file'
import { writeJsonAtomic } from './json-file'
import { repairDownloadsPaths } from './repair-downloads'

export const DOWNLOADS_MOVE_MARKER = path.join(DATA_DIR, 'downloads-moved.json')

type DownloadsMoveStatus = 'moved' | 'copied' | 'none'

interface DownloadsMoveResult {
  status: DownloadsMoveStatus
}

/**
 * Moves the old downloads folder to videos once.
 * A marker stops the walk. Every boot repairs paths left pointing at downloads.
 */
export async function migrateDownloadsDir(): Promise<DownloadsMoveResult> {
  const status = await moveDownloadsOnce()
  const repair = await repairDownloadsPaths()

  if (repair.uploads > 0 || repair.records > 0) {
    console.log(
      `[unplatform-ai] repaired ${repair.uploads} upload links and ${repair.records} records after the downloads move`,
    )
  }

  return { status }
}

async function moveDownloadsOnce(): Promise<DownloadsMoveStatus> {
  if (await exists(DOWNLOADS_MOVE_MARKER)) {
    return 'none'
  }

  const hasLegacy = await isDirectory(LEGACY_DOWNLOADS_DIR)

  if (!hasLegacy) {
    if (await isDirectory(VIDEOS_DIR)) {
      await writeMarker()
    }

    return 'none'
  }

  if (!(await exists(VIDEOS_DIR))) {
    const didRename = await renameDirectory()

    if (didRename) {
      await writeMarker()

      return 'moved'
    }
  }

  await copyTree({ source: LEGACY_DOWNLOADS_DIR, target: VIDEOS_DIR })

  if (!(await treesMatch({ source: LEGACY_DOWNLOADS_DIR, target: VIDEOS_DIR }))) {
    throw new Error('downloads move verification failed')
  }

  await removeTreeInside(LEGACY_DOWNLOADS_DIR)
  await writeMarker()

  return 'copied'
}

async function renameDirectory(): Promise<boolean> {
  try {
    await renamePath(LEGACY_DOWNLOADS_DIR, VIDEOS_DIR)

    return true
  } catch {
    return false
  }
}

interface CopyTreeParams {
  source: string
  target: string
}

async function copyTree(params: CopyTreeParams): Promise<void> {
  const { source, target } = params

  await fs.mkdir(target, { recursive: true, mode: 0o700 })

  const entries = await fs.readdir(source, { withFileTypes: true })

  for (const entry of entries) {
    const from = path.join(source, entry.name)
    const to = path.join(target, entry.name)

    if (entry.isDirectory()) {
      await copyTree({ source: from, target: to })
      continue
    }

    await fs.copyFile(from, to)
  }
}

interface TreesMatchParams {
  source: string
  target: string
}

async function treesMatch(params: TreesMatchParams): Promise<boolean> {
  const { source, target } = params
  const entries = await fs.readdir(source, { withFileTypes: true })

  for (const entry of entries) {
    if (!(await entryMatches({ source, target, entry }))) {
      return false
    }
  }

  return true
}

interface EntryMatchesParams {
  source: string
  target: string
  entry: Dirent
}

async function entryMatches(params: EntryMatchesParams): Promise<boolean> {
  const { source, target, entry } = params
  const from = path.join(source, entry.name)
  const to = path.join(target, entry.name)

  if (entry.isDirectory()) {
    if (!(await isDirectory(to))) {
      return false
    }

    return treesMatch({ source: from, target: to })
  }

  return sameFile({ from, to })
}

interface SameFileParams {
  from: string
  to: string
}

async function sameFile(params: SameFileParams): Promise<boolean> {
  const { from, to } = params

  const [source, target] = await Promise.all([
    fs.stat(from),
    fs.stat(to).catch(() => {
      return null
    }),
  ])

  if (isNil(target) || source.size !== target.size) {
    return false
  }

  return (await hashFile(from)) === (await hashFile(to))
}

async function hashFile(file: string): Promise<string> {
  const hash = createHash('sha256')

  for await (const chunk of createReadStream(file)) {
    hash.update(chunk)
  }

  return hash.digest('hex')
}

async function removeTreeInside(dir: string): Promise<void> {
  assertInsideStorage(dir)

  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => {
    return []
  })

  for (const entry of entries) {
    const full = path.join(dir, entry.name)

    if (entry.isDirectory() && !entry.isSymbolicLink()) {
      await removeTreeInside(full)
      continue
    }

    await fs.unlink(full).catch(ignoreMissing)
  }

  await fs.rmdir(dir).catch(ignoreMissing)
}

function assertInsideStorage(dir: string): void {
  const relative = path.relative(STORAGE_ROOT, dir)

  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error(`downloads move left the storage root: ${dir}`)
  }
}

function ignoreMissing(error: unknown): void {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
    throw error
  }
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file)

    return true
  } catch {
    return false
  }
}

async function isDirectory(dir: string): Promise<boolean> {
  const stat = await fs.stat(dir).catch(() => {
    return null
  })

  return stat?.isDirectory() === true
}

async function writeMarker(): Promise<void> {
  await writeJsonAtomic({
    file: DOWNLOADS_MOVE_MARKER,
    data: { from: 'downloads', to: 'videos', movedAt: new Date().toISOString() },
    opts: { mode: 0o600 },
  })
}
