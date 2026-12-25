import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isEqual, isNil, orderBy } from 'lodash-es'

import { STORAGE_TMP_DIR } from '../paths'
import { withLock } from '../sync/lock'
import { commitFile, flushFile, linkExclusive, renamePath } from './atomic-file'
import { removeTargetTemps } from './export-files'
import { type FileStamp, fileStamp } from './file-stamp'

const REPLACED_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_TMP_DIR, 'replaced')
const REPLACED_KEPT = 3

interface CopyOverParams {
  source: string
  target: string

  /** The file the person agreed to replace. */
  expected: FileStamp
}

export interface CopyOverResult {
  isSaved: boolean

  /** Path of the replaced file, when it had to stay next to the export. */
  keptAt: string | null
}

const NOT_SAVED: CopyOverResult = { isSaved: false, keptAt: null }

interface SwapParams {
  temp: string
  target: string
  expected: FileStamp
}

function isTaken(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'EEXIST'
}

/** Visible and with its extension, so a file that has to stay here can be found and opened. */
function asidePath(target: string): string {
  const { dir, name, ext } = path.parse(target)

  return path.join(dir, `${name} (before export ${randomUUID().slice(0, 8)})${ext}`)
}

/** Gives a file its name back. When the name is taken, it stays aside, and this is its path. */
async function putBack(aside: string, target: string): Promise<string | null> {
  try {
    await linkExclusive(aside, target)
    await fs.unlink(aside)

    return null
  } catch (error) {
    console.warn('[unplatform-ai] a replaced file stays at', aside, error)

    return aside
  }
}

/** Keeps the newest few. They are as large as the exports themselves. */
async function dropOldReplaced(): Promise<void> {
  const names = await fs.readdir(REPLACED_DIR)

  const files = await Promise.all(
    names.map(async (name) => {
      const file = path.join(REPLACED_DIR, name)

      return { file, movedAt: (await fs.stat(file)).ctimeMs }
    }),
  )

  for (const { file } of orderBy(files, 'movedAt', 'desc').slice(REPLACED_KEPT)) {
    await fs.unlink(file)
  }
}

/**
 * Takes the replaced file out of the way, into the app folder. A program that has it open can
 * write to it even now, so it is never deleted here. It stays next to the export when it was
 * changed, or when it is on another disk, which can not move it over. Then this is its path.
 */
async function retire(aside: string, expected: FileStamp): Promise<string | null> {
  if (!isEqual(await fileStamp(aside), expected)) {
    return aside
  }

  await fs.mkdir(REPLACED_DIR, { recursive: true, mode: 0o700 })
  await renamePath(aside, path.join(REPLACED_DIR, `${randomUUID()}-${path.basename(aside)}`))

  await dropOldReplaced().catch((error: unknown) => {
    console.warn('[unplatform-ai] old replaced files not removed', error)
  })

  return null
}

/**
 * No system call replaces a file only if it is still the same one. So the file there moves
 * aside first. What moved can be checked in peace, and nobody's bytes are ever lost.
 */
async function swapIn(params: SwapParams): Promise<CopyOverResult> {
  const { temp, target, expected } = params
  const aside = asidePath(target)

  await renamePath(target, aside)

  if (!isEqual(await fileStamp(aside), expected)) {
    return { isSaved: false, keptAt: await putBack(aside, target) }
  }

  try {
    await commitFile({ temp, target, isExclusive: true })
  } catch (error) {
    const keptAt = await putBack(aside, target)

    if (isTaken(error)) {
      return { isSaved: false, keptAt }
    }

    throw error
  }

  // The export is saved from here on. Trouble with the old file must not say otherwise.
  const keptAt = await retire(aside, expected).catch((error: unknown) => {
    console.warn('[unplatform-ai] a replaced file stays at', aside, error)

    return aside
  })

  return { isSaved: true, keptAt }
}

/**
 * Replaces the file the person agreed to replace, and no other one. Nothing is saved when
 * another file or other content is there by now. That file then stays as it is.
 */
export async function copyOver(params: CopyOverParams): Promise<CopyOverResult> {
  const { source, target, expected } = params

  return withLock(`export:${target}`, async () => {
    await removeTargetTemps(target)

    const temp = `${target}.tmp-${randomUUID()}`

    try {
      await fs.copyFile(source, temp)
      await flushFile(temp)

      const found = await fileStamp(target)

      if (isNil(found)) {
        await commitFile({ temp, target, isExclusive: true })

        return { isSaved: true, keptAt: null }
      }

      if (!isEqual(found, expected)) {
        return NOT_SAVED
      }

      return await swapIn({ temp, target, expected })
    } catch (error) {
      if (isTaken(error)) {
        return NOT_SAVED
      }

      throw error
    } finally {
      await fs.unlink(temp).catch(() => {})
    }
  })
}
