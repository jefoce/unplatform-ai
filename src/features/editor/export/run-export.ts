import { isNil } from 'lodash-es'
import { toast } from 'sonner'
import { create } from 'zustand'

import type { EditorExportJob } from '@/core/editor/api'
import {
  type ExportFormat,
  exportProject,
  type ExportSettings,
} from '@/core/editor/export-settings'
import { projectFrames } from '@/core/editor/timeline-math'
import type { EditorProject } from '@/core/editor/types'
import {
  cancelEditorExport,
  fetchEditorExport,
  saveEditorExport,
  startEditorExport,
} from '@/lib/api/editor'
import { toastError } from '@/lib/notify'
import { platform } from '@/lib/platform'

import { forgetTitles, sendTitles } from '../title/title-frames'
import { useExportSettings } from './export-store'

/** A finished file whose place could not be written to. */
export interface UnsavedFile {
  jobId: string
  name: string
  format: ExportFormat
}

interface ExportRunState {
  isRunning: boolean

  /** Name of the file that is being made. */
  name: string

  /** 0 to 100. */
  percent: number
  jobId: string | null
  unsaved: UnsavedFile | null
}

/**
 * The export belongs to the editor, not to its menu. It goes on while another project or
 * another tab is open.
 */
export const useExportRun = create<ExportRunState>(() => {
  return { isRunning: false, name: '', percent: 0, jobId: null, unsaved: null }
})

const POLL_MS = 400

/** Lost answers in a row before the export counts as failed. The render itself goes on meanwhile. */
const POLL_TRIES = 5

/** `path` is null when the browser downloads the file at the end. */
interface ExportTarget {
  path: string | null
  name: string
  format: ExportFormat
  project: EditorProject
  settings: ExportSettings
}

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

/** Name of the picked file, or of the project when the browser downloads it. */
function fileNameOf(target: ExportTarget): string {
  const { path, name, format } = target

  return path?.split(/[\\/]/).at(-1) ?? `${name}.${format}`
}

/** On another disk the app can not put a replaced file away, so it stays there. */
function tellKept(job: EditorExportJob): void {
  if (!isNil(job.keptFile)) {
    toast.info(`The file you replaced is still there as “${job.keptFile}”`)
  }
}

/** Asks for another place, after the first one did not work. */
export async function saveElsewhere(file: UnsavedFile): Promise<void> {
  const { jobId, name, format } = file

  try {
    const target = await platform.chooseTimelineTarget({ name, format })

    if (isNil(target?.path)) {
      return
    }

    const job = await saveEditorExport(jobId, target.path)

    useExportRun.setState({ unsaved: null })
    toast.success('Export saved')
    tellKept(job)
  } catch (error) {
    toastError(error)
  }
}

async function finishJob(job: EditorExportJob, target: ExportTarget): Promise<void> {
  const { name, format } = target

  if (job.state === 'failed') {
    throw new Error(job.error ?? 'The export failed')
  }

  if (job.state !== 'done') {
    return
  }

  if (!isNil(job.error)) {
    useExportRun.setState({ unsaved: { jobId: job.id, name, format } })
    toast.error(job.error)

    return
  }

  if (!job.isSaved) {
    await platform.downloadTimelineExport(job.id)
  }

  toast.success(`${fileNameOf(target)} saved`)
  tellKept(job)
}

/** Stops a job nobody waits for. When that fails too, the server is gone and the job with it. */
function dropJob(jobId: string): void {
  cancelEditorExport(jobId).catch(() => {})
}

async function renderFile(target: ExportTarget, attempt: AbortController): Promise<void> {
  const { project, settings, path } = target
  const { signal } = attempt
  // Titles are drawn in the size and at the rate of the file.
  const rendered = exportProject(project, settings)
  const span = { fromFrame: 0, toFrame: projectFrames(rendered) }

  await document.fonts.ready

  const titles = await sendTitles({ project: rendered, span, signal })

  signal.throwIfAborted()

  // The server gets this version of the project, so edits made meanwhile stay out of the file.
  const { id } = await startEditorExport({ project, settings, titles, savePath: path })

  if (signal.aborted) {
    dropJob(id)

    return
  }

  useExportRun.setState({ jobId: id })

  try {
    await finishJob(await followJob(id), target)
  } catch (error) {
    dropJob(id)

    throw error
  }
}

/** Asks where the file goes. Null when the dialog was cancelled or did not work. */
async function chooseTarget(project: EditorProject): Promise<ExportTarget | null> {
  const { settings } = useExportSettings.getState()
  const { format } = settings
  const { name } = project

  try {
    const place = await platform.chooseTimelineTarget({ name, format })

    if (isNil(place)) {
      return null
    }

    return { ...place, name, format, project, settings }
  } catch (error) {
    toastError(error)

    return null
  }
}

/** Asks for the place first. After that the export needs nobody, and saves itself. */
export async function runExport(project: EditorProject): Promise<void> {
  if (!isNil(current)) {
    return
  }

  const target = await chooseTarget(project)

  // Another export may have started from a second dialog.
  if (isNil(target) || !isNil(current)) {
    return
  }

  const attempt = new AbortController()

  current = attempt

  useExportRun.setState({
    isRunning: true,
    name: fileNameOf(target),
    percent: 0,
    jobId: null,
    unsaved: null,
  })

  try {
    await renderFile(target, attempt)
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
 * decides: a file that is already finished is saved.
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
