import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { type EnginePack, enginePackIsCompatible } from '@/core/engines/engine-pack'

import { commitFile, renamePath } from '../fs/atomic-file'
import { removeTreeIn } from '../fs/remove-tree'
import { folderBytes, sizeOrNull } from '../models/store'
import { ENGINES_DIR } from '../paths'
import { EnginePackError } from './errors'

const PACK_MARKER_FILE = '.pack.json'

/**
 * Turbopack ignores this path. Otherwise it traces the repo's own .cache folder into the build.
 */
const PACK_CACHE_ROOT = path.join(/*turbopackIgnore: true*/ ENGINES_DIR, '.cache')

export const InstalledPackMarkerSchema = z.object({
  id: z.string().min(1),
  version: z.string().min(1),
  files: z.array(z.string().min(1)).min(1),
  archiveSha256: z.string().regex(/^[0-9a-f]{64}$/),
  installedAt: z.string().min(1),
})

export type InstalledPackMarker = z.infer<typeof InstalledPackMarkerSchema>

export function enginesRoot(): string {
  return ENGINES_DIR
}

export function packDir(pack: EnginePack): string {
  return path.join(ENGINES_DIR, pack.id, pack.version)
}

export function packCacheDir(pack: EnginePack): string {
  return path.join(PACK_CACHE_ROOT, pack.id, pack.version)
}

export function packPartPath(pack: EnginePack): string {
  return path.join(packCacheDir(pack), 'archive.tgz.part')
}

export function packMarkerPath(pack: EnginePack): string {
  return path.join(packDir(pack), PACK_MARKER_FILE)
}

export async function ensureEnginesDir(): Promise<void> {
  await fs.mkdir(ENGINES_DIR, { recursive: true, mode: 0o700 })
}

export async function ensurePackCacheDir(pack: EnginePack): Promise<void> {
  await fs.mkdir(packCacheDir(pack), { recursive: true, mode: 0o700 })
}

export async function readPackMarker(pack: EnginePack): Promise<InstalledPackMarker | null> {
  return readMarkerAt(packDir(pack))
}

async function readMarkerAt(dir: string): Promise<InstalledPackMarker | null> {
  const raw = await fs
    .readFile(path.join(dir, PACK_MARKER_FILE), 'utf8')
    .catch((error: unknown) => {
      if (isMissing(error)) {
        return null
      }

      throw error
    })

  if (isNil(raw)) {
    return null
  }

  try {
    const parsed = InstalledPackMarkerSchema.safeParse(JSON.parse(raw))

    if (!parsed.success) {
      return null
    }

    return parsed.data
  } catch {
    return null
  }
}

interface WritePackMarkerParams {
  pack: EnginePack
  dir: string
  installedAt?: string
}

export async function writePackMarker(params: WritePackMarkerParams): Promise<void> {
  const { pack, dir } = params

  const marker: InstalledPackMarker = {
    id: pack.id,
    version: pack.version,
    files: [...pack.files],
    archiveSha256: pack.archiveSha256,
    installedAt: params.installedAt ?? new Date().toISOString(),
  }

  const target = path.join(dir, PACK_MARKER_FILE)
  const temp = `${target}.tmp`

  await fs.writeFile(temp, `${JSON.stringify(marker)}\n`, { mode: 0o600 })
  await commitFile({ temp, target })
}

export async function isEnginePackInstalled(pack: EnginePack): Promise<boolean> {
  if (!enginePackIsCompatible(pack)) {
    return false
  }

  const marker = await readPackMarker(pack)

  if (isNil(marker) || !markerMatchesPack({ marker, pack })) {
    return false
  }

  const dir = packDir(pack)

  for (const name of pack.files) {
    const isFile = await statIsFile(path.join(dir, name))

    if (!isFile) {
      return false
    }
  }

  return true
}

interface MarkerMatchesPackParams {
  marker: InstalledPackMarker
  pack: EnginePack
}

function markerMatchesPack(params: MarkerMatchesPackParams): boolean {
  const { marker, pack } = params

  if (
    marker.id !== pack.id ||
    marker.version !== pack.version ||
    marker.archiveSha256 !== pack.archiveSha256
  ) {
    return false
  }

  if (marker.files.length !== pack.files.length) {
    return false
  }

  return pack.files.every((name) => {
    return marker.files.includes(name)
  })
}

export async function sizeOf(file: string): Promise<number | null> {
  return sizeOrNull(file)
}

export async function packPartBytes(pack: EnginePack): Promise<number> {
  return (await sizeOrNull(packPartPath(pack))) ?? 0
}

export async function packBytesOnDisk(pack: EnginePack): Promise<number> {
  return folderBytes(packDir(pack))
}

/**
 * Moves a fully extracted and marked folder into the pack version path.
 */
interface CommitPackDirParams {
  pack: EnginePack
  tempDir: string
}

export async function commitPackDir(params: CommitPackDirParams): Promise<void> {
  const { pack, tempDir } = params
  const target = packDir(pack)
  const backup = path.join(path.dirname(target), `.${pack.version}.old-${randomUUID()}`)

  await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 })
  await removeTreeIn({ root: ENGINES_DIR, dir: backup })

  const hasTarget = await statIsDir(target)

  if (hasTarget) {
    await renamePath(target, backup)
  }

  try {
    await renamePath(tempDir, target)
  } catch (error) {
    if (hasTarget) {
      await renamePath(backup, target)
    }

    throw error
  }

  await removeTreeIn({ root: ENGINES_DIR, dir: backup })
}

export async function deleteEnginePackFiles(pack: EnginePack): Promise<void> {
  const dir = packDir(pack)

  await removeTreeIn({ root: ENGINES_DIR, dir })
  await removeTreeIn({ root: ENGINES_DIR, dir: packCacheDir(pack) })
  await rmdirIfEmpty(path.join(ENGINES_DIR, pack.id))
  await rmdirIfEmpty(path.join(PACK_CACHE_ROOT, pack.id))
  await rmdirIfEmpty(PACK_CACHE_ROOT)
}

async function rmdirIfEmpty(dir: string): Promise<void> {
  if (path.relative(ENGINES_DIR, dir).startsWith('..')) {
    throw new EnginePackError('file', 'Engine path left the engines folder')
  }

  await fs.rmdir(dir).catch(() => {
    return null
  })
}

async function statIsFile(file: string): Promise<boolean> {
  const stats = await fs.stat(file).catch(() => {
    return null
  })

  return !isNil(stats) && stats.isFile()
}

async function statIsDir(dir: string): Promise<boolean> {
  const stats = await fs.stat(dir).catch(() => {
    return null
  })

  return !isNil(stats) && stats.isDirectory()
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}
