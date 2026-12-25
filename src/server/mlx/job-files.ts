import 'server-only'

import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { messageOf } from '@/core/errors'
import { UPAI_JOB_KINDS, type UpaiJobKind } from '@/core/protocol/upai'

import { writeJsonAtomic } from '../fs/json-file'
import { removeTreeIn } from '../fs/remove-tree'
import { assertFfmpeg } from '../media/ffmpeg'
import { sizeOrNull, unlinkIfPresent } from '../models/store'
import { ENGINES_DIR } from '../paths'
import { MLX_BIN_DIR, MLX_WORK_DIR as WORK_DIR } from './engine'

const EXTENSIONS = { image: 'png', video: 'mp4' } satisfies Record<UpaiJobKind, string>

/** A finished clip waits this long for the app to fetch it after a restart. */
const KEEP_DAYS = 7
const DAY_MS = 86_400_000

const NOTE_SUFFIX = '.done.json'

/** What a restart has to know to hand over a finished run. */
const FinishedJobSchema = z.object({
  id: z.uuid(),
  model: z.string(),
  kind: z.enum(UPAI_JOB_KINDS),
  seed: z.number(),
  createdAt: z.string(),
  startedAt: z.string().nullable(),
  finishedAt: z.iso.datetime(),
})

export type FinishedMlxJob = z.infer<typeof FinishedJobSchema>

/** A job as the protocol names it: its kind picks the route and the file type. */
export type MlxJobRef = Pick<FinishedMlxJob, 'id' | 'kind'>

export function mlxJobFile(job: MlxJobRef): string {
  return path.join(WORK_DIR, `${job.id}.${EXTENSIONS[job.kind]}`)
}

function noteFile(id: string): string {
  return path.join(WORK_DIR, `${id}${NOTE_SUFFIX}`)
}

export function mlxUploadFile(sha256: string): string {
  return path.join(WORK_DIR, `upload-${sha256}`)
}

/** Sound and pictures Python converts for one worker. */
export function createWorkerTempDir(): string {
  const dir = path.join(WORK_DIR, `tmp-${randomUUID()}`)

  mkdirSync(dir, { recursive: true, mode: 0o700 })

  return dir
}

export async function removeWorkerTempDir(dir: string): Promise<void> {
  await removeTreeIn({ root: ENGINES_DIR, dir }).catch((error: unknown) => {
    // The next start of the app removes it.
    console.error('[mlx] temporary files were not removed', messageOf(error, 'unknown'))
  })
}

/** Written when a run is done, so its result outlives a restart of the app. */
export async function keepFinishedJob(job: FinishedMlxJob): Promise<void> {
  await writeJsonAtomic({ file: noteFile(job.id), data: FinishedJobSchema.parse(job) })
}

export async function removeJobFiles(job: MlxJobRef): Promise<void> {
  await unlinkIfPresent(mlxJobFile(job))
  await unlinkIfPresent(noteFile(job.id))
}

/** Runs at boot. Returns the results nobody fetched yet, and removes everything else. */
export async function resetMlxWorkDir(): Promise<FinishedMlxJob[]> {
  await fs.mkdir(WORK_DIR, { recursive: true, mode: 0o700 })

  const entries = await fs.readdir(WORK_DIR, { withFileTypes: true })
  const kept: FinishedMlxJob[] = []

  for (const { name } of entries) {
    const job = await finishedJobOf(name)

    if (!isNil(job)) {
      kept.push(job)
    }
  }

  const keptFiles = new Set(
    kept.flatMap((job) => {
      return [mlxJobFile(job), noteFile(job.id)]
    }),
  )

  for (const entry of entries) {
    const file = path.join(WORK_DIR, entry.name)

    if (entry.isDirectory()) {
      await removeTreeIn({ root: ENGINES_DIR, dir: file })
    } else if (!keptFiles.has(file)) {
      await unlinkIfPresent(file)
    }
  }

  await linkFfmpeg()

  return kept
}

async function finishedJobOf(name: string): Promise<FinishedMlxJob | null> {
  if (!name.endsWith(NOTE_SUFFIX)) {
    return null
  }

  const text = await fs.readFile(path.join(WORK_DIR, name), 'utf8')
  const parsed = FinishedJobSchema.safeParse(jsonOf(text))

  if (!parsed.success || name !== `${parsed.data.id}${NOTE_SUFFIX}`) {
    return null
  }

  const age = Date.now() - Date.parse(parsed.data.finishedAt)
  const hasResult = !isNil(await sizeOrNull(mlxJobFile(parsed.data)))

  if (!hasResult || age > KEEP_DAYS * DAY_MS) {
    return null
  }

  return parsed.data
}

function jsonOf(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** The video runtime looks for a program named ffmpeg. This gives it the app's own. */
async function linkFfmpeg(): Promise<void> {
  await fs.mkdir(MLX_BIN_DIR, { recursive: true, mode: 0o700 })
  await fs.symlink(assertFfmpeg().path, path.join(MLX_BIN_DIR, 'ffmpeg'))
}
