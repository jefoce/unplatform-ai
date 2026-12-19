import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isEmpty } from 'lodash-es'

import { removeOwnedFile } from '../fs/json-file'
import { THUMBS_DIR } from '../paths'
import { thumbRefTag } from './thumb-ref'

/**
 * Drops every cached thumb, poster and blur that belongs to one of the refs.
 * The ref tag in the file name makes the lookup possible without a reverse hash.
 */
export async function removeThumbsForRefs(refs: readonly string[]): Promise<void> {
  if (isEmpty(refs)) {
    return
  }

  const tags = new Set(
    refs.map((ref) => {
      return `.${thumbRefTag(ref)}.`
    }),
  )

  const names = await fs.readdir(THUMBS_DIR).catch(() => {
    return []
  })

  await Promise.all(
    names
      .filter((name) => {
        return [...tags].some((tag) => {
          return name.includes(tag)
        })
      })
      .map(async (name) => {
        try {
          await removeOwnedFile(path.join(THUMBS_DIR, name))
        } catch (error) {
          console.warn('[unplatform-ai] thumb delete failed', name, error)
        }
      }),
  )
}
