import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isEqual, isNil } from 'lodash-es'

import { withLock } from '../sync/lock'
import { commitFile, flushFile, linkExclusive, renamePath } from './atomic-file'
import { removeTargetTemps } from './export-files'
import { type FileStamp, fileStamp } from './file-stamp'

interface CopyOverParams {
  source: string
  target: string

  /** The file the person agreed to replace. */
  expected: FileStamp
}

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

/** Gives a file its name back. When the name is taken, the file stays where it is. */
async function putBack(aside: string, target: string): Promise<void> {
  try {
    await linkExclusive(aside, target)
    await fs.unlink(aside)
  } catch (error) {
    console.warn('[unplatform-ai] a replaced file stays at', aside, error)
  }
}

/**
 * No system call replaces a file only if it is still the same one. So the file there moves
 * aside first. What moved can be checked in peace, and nobody's bytes are ever lost.
 */
async function swapIn(params: SwapParams): Promise<boolean> {
  const { temp, target, expected } = params
  const aside = asidePath(target)

  await renamePath(target, aside)

  try {
    if (!isEqual(await fileStamp(aside), expected)) {
      await putBack(aside, target)

      return false
    }

    await commitFile({ temp, target, isExclusive: true })
  } catch (error) {
    await putBack(aside, target)

    throw error
  }

  // A program that had the file open can still have written to it.
  if (isEqual(await fileStamp(aside), expected)) {
    await fs.unlink(aside)
  }

  return true
}

/**
 * Replaces the file the person agreed to replace, and no other one. False when another file
 * or other content is there by now. That file then stays as it is.
 */
export async function copyOver(params: CopyOverParams): Promise<boolean> {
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

        return true
      }

      return isEqual(found, expected) && (await swapIn({ temp, target, expected }))
    } catch (error) {
      if (isTaken(error)) {
        return false
      }

      throw error
    } finally {
      await fs.unlink(temp).catch(() => {})
    }
  })
}
