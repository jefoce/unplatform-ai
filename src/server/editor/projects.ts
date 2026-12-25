import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isEmpty, isNil, sortBy, uniq } from 'lodash-es'

import type { EditorProjectSummary } from '@/core/editor/api'
import { type EditorProject, EditorProjectSchema } from '@/core/editor/types'

import { HttpError } from '../errors'
import { readJson, removeOwnedFile, writeJsonAtomic } from '../fs/json-file'
import { isUuid, resolveMediaRef } from '../fs/media-ref'
import { STORAGE_ROOT } from '../paths'
import { createLimiter } from '../sync/limiter'
import { withLock } from '../sync/lock'

const EDITOR_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_ROOT, 'editor')

function projectPath(id: string): string {
  if (!isUuid(id)) {
    throw new HttpError(400, 'Invalid project id')
  }

  return path.join(EDITOR_DIR, `${id}.json`)
}

export async function getEditorProject(id: string): Promise<EditorProject> {
  const project = await readJson(projectPath(id), EditorProjectSchema)

  if (!project) {
    throw new HttpError(404, 'Project not found')
  }

  return project
}

export async function saveEditorProject(project: EditorProject): Promise<void> {
  const file = projectPath(project.id)

  await withLock(`editor:${project.id}`, async () => {
    await fs.mkdir(EDITOR_DIR, { recursive: true, mode: 0o700 })
    await writeJsonAtomic({ file, data: project })
  })
}

export async function deleteEditorProject(id: string): Promise<void> {
  const file = projectPath(id)

  await withLock(`editor:${id}`, async () => {
    await removeOwnedFile(file)
  })
}

export interface ProjectScan<T> {
  found: T[]

  /** Files, or the whole folder, that are there but could not be read. */
  unreadable: number
}

/** Any other error, such as missing rights or a failing disk, says nothing about the file. */
function isGone(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

const scanLimiter = createLimiter('editorProjectScan', 8)

/** Reads every project once, a few at a time, and keeps what `visit` returns. */
export async function scanProjects<T>(
  visit: (project: EditorProject, updatedAt: Date) => T | null,
): Promise<ProjectScan<T>> {
  let unreadable = 0

  const names = await fs.readdir(EDITOR_DIR).catch((error: unknown): string[] => {
    // Without the list nobody knows what the projects use.
    if (!isGone(error)) {
      unreadable += 1
    }

    return []
  })

  const files = names.filter((name) => {
    return name.endsWith('.json') && isUuid(name.slice(0, -'.json'.length))
  })

  const visited = await Promise.all(
    files.map((name) => {
      return scanLimiter.run(async () => {
        const file = path.join(EDITOR_DIR, name)

        const stats = await fs.stat(file).catch((error: unknown) => {
          // Only a file deleted since the folder was listed is no project any more.
          if (!isGone(error)) {
            unreadable += 1
          }

          return null
        })

        if (isNil(stats)) {
          return null
        }

        const project = await readJson(file, EditorProjectSchema)

        if (isNil(project)) {
          unreadable += 1

          return null
        }

        return visit(project, stats.mtime)
      })
    }),
  )

  const found = visited.flatMap((entry) => {
    if (isNil(entry)) {
      return []
    }

    return [entry]
  })

  return { found, unreadable }
}

/** Every project, newest change first. */
export async function listEditorProjects(): Promise<EditorProjectSummary[]> {
  const { found } = await scanProjects((project, updatedAt): EditorProjectSummary => {
    const { id, name, clips } = project

    return { id, name, updatedAt: updatedAt.toISOString(), clipCount: clips.length }
  })

  return sortBy(found, 'updatedAt').toReversed()
}

/** Absolute path of one source, or null when the item or its file is gone. */
export async function sourcePath(ref: string): Promise<string | null> {
  try {
    const media = await resolveMediaRef(ref.split('/'))

    await fs.access(media.absolutePath)

    return media.absolutePath
  } catch {
    return null
  }
}

export async function missingRefs(project: EditorProject): Promise<string[]> {
  const refs = uniq(
    project.clips.map((clip) => {
      return clip.sourceRef
    }),
  ).filter((ref) => {
    return !isEmpty(ref)
  })

  const paths = await Promise.all(refs.map(sourcePath))

  return refs.filter((_, index) => {
    return isNil(paths[index])
  })
}
