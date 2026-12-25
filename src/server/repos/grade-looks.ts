import 'server-only'

import { randomUUID } from 'node:crypto'
import path from 'node:path'

import { compact, isNil, sortBy } from 'lodash-es'

import {
  type GradeLook,
  type GradeLookCreate,
  GradeLookSchema,
  LOOKS_MAX,
} from '@/core/grade/looks'

import { HttpError } from '../errors'
import { listJsonFileNames, readJson, removeOwnedFile, writeJsonAtomic } from '../fs/json-file'
import { GRADE_LOOKS_DIR } from '../paths'
import { withLock } from '../sync/lock'

function lookFile(id: string): string {
  return path.join(GRADE_LOOKS_DIR, `${id}.json`)
}

/**
 * Every readable look, oldest first. A broken file is skipped and logged by the reader.
 */
export async function listGradeLooks(): Promise<GradeLook[]> {
  const names = await listJsonFileNames(GRADE_LOOKS_DIR)

  const looks = await Promise.all(
    names.map((name) => {
      return readJson(path.join(GRADE_LOOKS_DIR, name), GradeLookSchema)
    }),
  )

  return sortBy(compact(looks), 'createdAt')
}

/**
 * Saves a look. A name that exists already is replaced, so saving twice never makes twins.
 */
export async function saveGradeLook(body: GradeLookCreate): Promise<GradeLook> {
  return withLock('grade-looks', async () => {
    const looks = await listGradeLooks()

    const same = looks.find((item) => {
      return item.name.toLowerCase() === body.name.toLowerCase()
    })

    if (isNil(same) && looks.length >= LOOKS_MAX) {
      throw new HttpError(409, `You can save up to ${LOOKS_MAX} looks. Delete one first.`)
    }

    const id = same?.id ?? randomUUID()

    const saved: GradeLook = {
      id,
      name: body.name,
      createdAt: same?.createdAt ?? new Date().toISOString(),
      // A match belongs to one picture, never to a look.
      grade: { ...body.grade, match: null, look: id },
    }

    await writeJsonAtomic({ file: lookFile(id), data: saved })

    return saved
  })
}

export async function removeGradeLook(id: string): Promise<void> {
  await removeOwnedFile(lookFile(id))
}
