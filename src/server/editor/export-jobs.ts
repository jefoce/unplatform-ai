import 'server-only'

import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { dropRight, isNil } from 'lodash-es'

import type { EditorExportBody, EditorExportJob } from '@/core/editor/api'
import type { ExportFormat } from '@/core/editor/export-settings'
import { EDITOR_EXPORT_FILES_KEPT } from '@/core/editor/limits'
import { messageOf } from '@/core/errors'
import { typedFileName } from '@/core/media/file-names'

import { HttpError } from '../errors'
import { commitFile } from '../fs/atomic-file'
import { removeFile } from '../fs/json-file'
import { removeTempDir } from '../fs/temp-dir'
import { globalState } from '../global-state'
import { STORAGE_TMP_DIR } from '../paths'
import { createLimiter } from '../sync/limiter'
import { assertExportable, renderProject } from './export'
import { claimExportTarget, copyToTarget, type ExportTarget } from './export-target'

type JobStep = 'waiting' | 'rendering'

interface StoredJob {
  view: EditorExportJob
  step: JobStep
  startedAt: number
  controller: AbortController
  format: ExportFormat
  name: string

  /** Place the person picked before the render. */
  target: ExportTarget | null

  /** Finished file that is not saved yet. It goes when newer ones need the room. */
  file: string | null
}

/** Finished files wait here. The folder of their render is gone by then. */
const EXPORTS_DIR = path.join(/*turbopackIgnore: true*/ STORAGE_TMP_DIR, 'editor-exports')

/** Finished jobs kept for a late status call. */
const JOBS_KEPT = 20

const jobs = globalState('editorExports', () => {
  return new Map<string, StoredJob>()
})

const limiter = createLimiter('editorExportQueue', 1)

function jobOf(id: string): StoredJob {
  const job = jobs.get(id)

  if (isNil(job)) {
    throw new HttpError(404, 'Export not found')
  }

  return job
}

function update(job: StoredJob, change: Partial<EditorExportJob>): void {
  job.view = {
    ...job.view,
    ...change,
    elapsedMs: Math.round(performance.now() - job.startedAt),
  }
}

/** Forgets a finished job together with its file. */
async function dropJob(job: StoredJob): Promise<void> {
  jobs.delete(job.view.id)

  if (!isNil(job.file)) {
    await removeFile(job.file).catch((error: unknown) => {
      console.warn('[unplatform-ai] export cleanup failed', job.view.id, error)
    })
  }
}

/** Keeps the newest jobs, and only a few of the large files. */
async function dropOldJobs(): Promise<void> {
  const finished = [...jobs.values()].filter((job) => {
    return job.view.state !== 'running'
  })

  const withFile = finished.filter((job) => {
    return !isNil(job.file)
  })

  const old = new Set([
    ...dropRight(finished, JOBS_KEPT),
    ...dropRight(withFile, EDITOR_EXPORT_FILES_KEPT),
  ])

  for (const job of old) {
    await dropJob(job)
  }
}

/** Files of an earlier run of the app. No job knows them any more. */
async function dropLostFiles(): Promise<void> {
  for (const name of await fs.readdir(EXPORTS_DIR)) {
    if (!jobs.has(path.parse(name).name)) {
      await removeFile(path.join(EXPORTS_DIR, name))
    }
  }
}

/** Moves the finished file out of the folder of its render, which goes away. */
async function keepFile(job: StoredJob, file: string): Promise<string> {
  const target = path.join(EXPORTS_DIR, `${job.view.id}.${job.format}`)

  await fs.mkdir(EXPORTS_DIR, { recursive: true, mode: 0o700 })
  await dropLostFiles()
  await commitFile({ temp: file, target })

  return target
}

/** Saves the file where the person wanted it. When that fails, the render is not lost. */
async function finishFile(job: StoredJob, file: string): Promise<void> {
  let error: string | null = null

  if (!isNil(job.target)) {
    try {
      const keptFile = await copyToTarget(file, job.target)

      update(job, { state: 'done', percent: 100, isSaved: true, keptFile })

      return
    } catch (problem) {
      error = messageOf(problem)
    }
  }

  job.file = await keepFile(job, file)
  update(job, { state: 'done', percent: 100, error })
}

async function renderJob(job: StoredJob, body: EditorExportBody): Promise<void> {
  const { signal } = job.controller
  const dir = path.join(STORAGE_TMP_DIR, `editor-${job.view.id}`)

  signal.throwIfAborted()
  job.step = 'rendering'
  await fs.mkdir(dir, { recursive: true, mode: 0o700 })

  try {
    const file = await renderProject({
      body,
      dir,
      signal,
      onProgress: (percent) => {
        update(job, { percent })
      },
    })

    signal.throwIfAborted()
    await finishFile(job, file)
  } finally {
    await removeTempDir(dir)
  }
}

async function runJob(job: StoredJob, body: EditorExportBody): Promise<void> {
  try {
    await renderJob(job, body)
  } catch (error) {
    if (job.controller.signal.aborted) {
      update(job, { state: 'cancelled' })
    } else {
      update(job, { state: 'failed', error: messageOf(error) })
    }
  }

  await dropOldJobs()
}

/** Starts an export and returns at once. One export runs at a time. */
export async function startExport(body: EditorExportBody): Promise<EditorExportJob> {
  const { savePath } = body

  let target: ExportTarget | null = null

  await assertExportable(body.project)

  if (!isNil(savePath)) {
    target = await claimExportTarget(savePath, body.settings.format)
  }

  const id = randomUUID()

  const job: StoredJob = {
    view: {
      id,
      state: 'running',
      percent: 0,
      isSaved: false,
      keptFile: null,
      error: null,
      elapsedMs: 0,
    },
    step: 'waiting',
    startedAt: performance.now(),
    controller: new AbortController(),
    format: body.settings.format,
    name: body.project.name,
    target,
    file: null,
  }

  jobs.set(id, job)

  void limiter.run(() => {
    return runJob(job, body)
  })

  return job.view
}

export function exportJob(id: string): EditorExportJob {
  return jobOf(id).view
}

/** Stops an export. One that is already finished stays as it is. */
export function cancelExport(id: string): EditorExportJob {
  const job = jobOf(id)

  job.controller.abort()

  if (job.step === 'waiting') {
    update(job, { state: 'cancelled' })
  }

  return job.view
}

interface ExportFile {
  file: string
  name: string
}

/** Finished file of an export, until newer ones push it out. */
export function exportFile(id: string): ExportFile {
  const job = jobOf(id)

  if (isNil(job.file)) {
    throw new HttpError(409, 'This export has no file')
  }

  return { file: job.file, name: `${typedFileName(job.name)}.${job.format}` }
}

/** Saves a finished file at another place, after the first one did not work. */
export async function saveExportFile(id: string, target: string): Promise<EditorExportJob> {
  const { file } = exportFile(id)
  const job = jobOf(id)

  const keptFile = await copyToTarget(file, await claimExportTarget(target, job.format))

  update(job, { isSaved: true, keptFile, error: null })

  return job.view
}
