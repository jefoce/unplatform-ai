import 'server-only'

import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { HttpError } from '../errors'
import { renameOrKeepExisting } from '../fs/atomic-file'
import { CACHE_DIR, tempSuffix } from '../paths'
import { createLimiter } from '../sync/limiter'
import { withLock } from '../sync/lock'
import { sourcePath } from './projects'

const EDITOR_CACHE_DIR = path.join(/*turbopackIgnore: true*/ CACHE_DIR, 'editor')
/** Raise it when the settings of a cached file change. */
const CACHE_VERSION = 2

const limiter = createLimiter('editorCache', 2)

interface CachedFileParams {
  ref: string

  /** File name ending, such as `video.mp4`. */
  name: string
  build: (source: string, target: string) => Promise<void>
}

/**
 * One file made from a source, built on first use. The source time is part of the
 * name, so a changed source gets a new file.
 */
export async function cachedFile(params: CachedFileParams): Promise<string> {
  const { ref, name, build } = params
  const source = await sourcePath(ref)

  if (isNil(source)) {
    throw new HttpError(404, 'Source file is missing')
  }

  const { mtimeMs, size } = await fs.stat(source)
  const id = `${CACHE_VERSION}:${ref}:${mtimeMs}:${size}`
  const key = createHash('sha1').update(id).digest('hex')
  const target = path.join(EDITOR_CACHE_DIR, `${key}.${name}`)

  await withLock(`editor-cache:${target}`, async () => {
    const isBuilt = await fs.access(target).then(
      () => {
        return true
      },
      () => {
        return false
      },
    )

    if (isBuilt) {
      return
    }

    await fs.mkdir(EDITOR_CACHE_DIR, { recursive: true, mode: 0o700 })

    await limiter.run(async () => {
      const temp = path.join(EDITOR_CACHE_DIR, `${key}${tempSuffix()}.${name}`)

      try {
        await build(source, temp)
        await renameOrKeepExisting(temp, target)
      } finally {
        await fs.rm(temp, { force: true })
      }
    })
  })

  return target
}
