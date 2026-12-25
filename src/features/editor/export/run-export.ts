import { isNil } from 'lodash-es'
import { toast } from 'sonner'
import { create } from 'zustand'

import type { EditorExportJob } from '@/core/editor/api'
import { type ExportFormat, exportProject } from '@/core/editor/export-settings'
import { projectFrames } from '@/core/editor/timeline-math'
import type { EditorProject } from '@/core/editor/types'
import { cancelEditorExport, fetchEditorExport, startEditorExport } from '@/lib/api/editor'
import { ApiError } from '@/lib/fetcher'
import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'

import { forgetTitles, sendTitles } from '../title/title-frames'
import { useExportSettings } from './export-store'

/** A finished file that is not in History. It can be saved again until the app closes. */
export interface ExportedFile {
  jobId: string
  name: string
  ext: ExportFormat
}

interface ExportRunState {
  isRunning: boolean

  /** 0 to 100. */
  percent: number
  jobId: string | null
  lastFile: ExportedFile | null
}

/**
 * The export belongs to the editor, not to its menu. It goes on while another project or
 * another tab is open.
 */
export const useExportRun = create<ExportRunState>(() => {
  return { isRunning: false, percent: 0, jobId: null, lastFile: null }
})

const POLL_MS = 400

/** Lost answers in a row before the export counts as failed. The render itself goes on meanwhile. */
const POLL_TRIES = 5

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

/** One press on Export. Only the current one may touch the store. */
let current: AbortController | null = null

function isCurrent(attempt: AbortController): boolean {
  return current === attempt
}

/** Asks until the job ends. */
async function followJob(jobId: string): Promise<EditorExportJob> {
  let failures = 0

  for (;;) {
    try {
      const job = await fetchEditorExport(jobId)

      failures = 0

      if (job.state !== 'running') {
        return job
      }

      useExportRun.setState({ percent: job.percent })
    } catch (error) {
      failures += 1

      if (failures >= POLL_TRIES) {
        throw error
      }
    }

    await wait(POLL_MS)
  }
}

/** The server keeps only the last few files. */
async function isFileThere(jobId: string): Promise<boolean> {
  try {
    await fetchEditorExport(jobId)

    return true
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return false
    }

    throw error
  }
}

export async function saveExportedFile(file: ExportedFile): Promise<void> {
  try {
    if (!(await isFileThere(file.jobId))) {
      useExportRun.setState({ lastFile: null })
      toast.error('This file is gone. Export it again')

      return
    }

    if (await platform.saveTimelineExport(file)) {
      toast.success('Export saved')
    }
  } catch (error) {
    toastError(error)
  }
}

async function finishJob(job: EditorExportJob, file: ExportedFile): Promise<void> {
  if (job.state === 'failed') {
    throw new Error(job.error ?? 'The export failed')
  }

  if (job.state !== 'done') {
    return
  }

  if (!isNil(job.recordId)) {
    toast.success('Export saved to History')

    return
  }

  useExportRun.setState({ lastFile: file })
  await saveExportedFile(file)
}

/** Stops a job nobody waits for. When that fails too, the server is gone and the job with it. */
function dropJob(jobId: string): void {
  cancelEditorExport(jobId).catch(() => {})
}

async function renderFile(project: EditorProject, attempt: AbortController): Promise<void> {
  const { signal } = attempt
  const { settings } = useExportSettings.getState()
  // Titles are drawn in the size and at the rate of the file.
  const rendered = exportProject(project, settings)
  const span = { fromFrame: 0, toFrame: projectFrames(rendered) }

  await document.fonts.ready

  const titles = await sendTitles({ project: rendered, span, signal })

  signal.throwIfAborted()

  // The server gets this version of the project, so edits made meanwhile stay out of the file.
  const { id } = await startEditorExport({ project, settings, titles })

  if (signal.aborted) {
    dropJob(id)

    return
  }

  useExportRun.setState({ jobId: id })

  try {
    await finishJob(await followJob(id), { jobId: id, name: project.name, ext: settings.format })
  } catch (error) {
    dropJob(id)

    throw error
  }
}

export async function runExport(project: EditorProject): Promise<void> {
  if (!isNil(current)) {
    return
  }

  const attempt = new AbortController()

  current = attempt
  useExportRun.setState({ isRunning: true, percent: 0, jobId: null })

  try {
    await renderFile(project, attempt)
  } catch (error) {
    if (!attempt.signal.aborted) {
      // The server may have dropped old title pictures. The next try sends them again.
      forgetTitles()
      toastError(error)
    }
  } finally {
    // A new export may have started after this one was cancelled.
    if (isCurrent(attempt)) {
      release()
    }
  }
}

function release(): void {
  current = null
  useExportRun.setState({ isRunning: false, percent: 0, jobId: null })
}

/**
 * Before the server has the job, a cancel ends the export at once. Afterwards the server
 * decides: a file that is already going to History still arrives there, and the page says so.
 */
export function cancelExport(): void {
  const { jobId } = useExportRun.getState()

  if (isNil(jobId)) {
    current?.abort()
    release()
  } else {
    cancelEditorExport(jobId).catch(toastError)
  }
}
