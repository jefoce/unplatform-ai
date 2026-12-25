import '@/features/editor/export/export-job'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useEditorStore } from '@/features/editor/editor-store'
import {
  cancelExport,
  runExport,
  saveExportedFile,
  useExportRun,
} from '@/features/editor/export/run-export'
import { useTimelineExportJob } from '@/features/shared/timeline-export-job'
import { ApiError } from '@/lib/fetcher'

import { deferred } from './helpers/deferred'
import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const mocks = vi.hoisted(() => {
  return {
    start: vi.fn(),
    fetch: vi.fn(),
    cancel: vi.fn(),
    save: vi.fn(),
    titles: vi.fn(),
    success: vi.fn(),
    error: vi.fn(),
    toastError: vi.fn(),
  }
})

vi.mock('@/lib/api/editor', () => {
  return {
    startEditorExport: mocks.start,
    fetchEditorExport: mocks.fetch,
    cancelEditorExport: mocks.cancel,
  }
})

vi.mock('@/lib/platform', () => {
  return { platform: { saveTimelineExport: mocks.save } }
})

vi.mock('@/lib/notify', () => {
  return { toastError: mocks.error }
})

vi.mock('sonner', () => {
  return { toast: { success: mocks.success, error: mocks.toastError } }
})

vi.mock('@/features/editor/title/title-frames', () => {
  return { sendTitles: mocks.titles, forgetTitles: vi.fn() }
})

const PROJECT = project([clip({})])

function job(state: string) {
  return { id: 'job', state, percent: 50, error: 'No room on the disk', elapsedMs: 1 }
}

beforeEach(() => {
  vi.stubGlobal('document', { fonts: { ready: Promise.resolve() } })
  vi.clearAllMocks()
  mocks.titles.mockResolvedValue([])
  mocks.start.mockResolvedValue(job('running'))
  mocks.save.mockResolvedValue(true)
  mocks.cancel.mockResolvedValue(job('cancelled'))
  useExportRun.setState({ isRunning: false, name: '', percent: 0, jobId: null, lastFile: null })
})

describe('running an export', () => {
  it('opens the save dialog for an MP4 too', async () => {
    mocks.fetch.mockResolvedValue(job('done'))
    await runExport(PROJECT)

    expect(mocks.save).toHaveBeenCalledWith({ jobId: 'job', name: 'Test', ext: 'mp4' })
    expect(mocks.success).toHaveBeenCalledWith('Export saved')
    expect(useExportRun.getState().isRunning).toBe(false)
  })

  it('keeps a file whose save dialog was closed, so it can be saved again', async () => {
    mocks.fetch.mockResolvedValue(job('done'))
    mocks.save.mockResolvedValueOnce(false)
    await runExport(PROJECT)

    const { lastFile } = useExportRun.getState()

    expect(lastFile).toMatchObject({ jobId: 'job', name: 'Test' })
    expect(mocks.success).not.toHaveBeenCalled()

    if (lastFile) {
      await saveExportedFile(lastFile)
    }

    expect(mocks.success).toHaveBeenCalledWith('Export saved')
    expect(useExportRun.getState().lastFile).toMatchObject({ isSaved: true })
  })

  it('stays in Jobs until its file is saved', async () => {
    const answer = deferred<unknown>()

    mocks.fetch.mockReturnValueOnce(answer.promise).mockResolvedValue(job('done'))
    mocks.save.mockResolvedValueOnce(false)

    const run = runExport(PROJECT)

    expect(useTimelineExportJob.getState().job).toMatchObject({ title: 'Test', percent: 0 })
    answer.resolve(job('done'))
    await run

    expect(useTimelineExportJob.getState().job).toMatchObject({ title: 'Test.mp4', percent: null })
    useTimelineExportJob.getState().job?.onSave()

    await vi.waitFor(() => {
      expect(useTimelineExportJob.getState().job).toBeNull()
    })
  })

  it('leaves the next export free while a save dialog is open', async () => {
    const dialog = deferred<boolean>()

    mocks.fetch.mockResolvedValue(job('done'))
    mocks.save.mockReturnValueOnce(dialog.promise)

    const run = runExport(PROJECT)

    await vi.waitFor(() => {
      expect(mocks.save).toHaveBeenCalled()
    })

    expect(useExportRun.getState().isRunning).toBe(false)
    dialog.resolve(true)
    await run
  })

  it('starts nothing on the server when it is canceled while titles are drawn', async () => {
    mocks.titles.mockImplementation(async () => {
      cancelExport()

      return []
    })

    await runExport(PROJECT)

    expect(mocks.start).not.toHaveBeenCalled()
    expect(mocks.error).not.toHaveBeenCalled()
  })

  it('tells why it failed and is ready for the next try', async () => {
    mocks.fetch.mockResolvedValue(job('failed'))
    await runExport(PROJECT)

    expect(mocks.error.mock.calls[0]?.[0]).toMatchObject({ message: 'No room on the disk' })
    expect(useExportRun.getState().isRunning).toBe(false)
  })

  it('sends the project as it was at the start, whatever is edited meanwhile', async () => {
    mocks.fetch.mockResolvedValue(job('done'))

    const fonts = deferred<void>()

    vi.stubGlobal('document', { fonts: { ready: fonts.promise } })
    useEditorStore.getState().load(PROJECT)

    const run = runExport(PROJECT)

    useEditorStore.getState().edit((entry) => {
      return { ...entry, name: 'Newer' }
    })

    fonts.resolve()
    await run

    expect(mocks.start.mock.calls[0]?.[0]).toMatchObject({ project: { name: 'Test' } })
    expect(useEditorStore.getState().project?.name).toBe('Newer')
  })
})

describe('cancelling an export', () => {
  it('stops a job whose number arrives after the cancel', async () => {
    const answer = deferred<unknown>()

    mocks.start.mockReturnValue(answer.promise)

    const run = runExport(PROJECT)

    await vi.waitFor(() => {
      expect(mocks.start).toHaveBeenCalled()
    })

    cancelExport()
    expect(useExportRun.getState().isRunning).toBe(false)

    answer.resolve(job('running'))
    await run

    expect(mocks.cancel).toHaveBeenCalledWith('job')
    expect(mocks.fetch).not.toHaveBeenCalled()
    expect(useExportRun.getState().jobId).toBeNull()
  })

  it('keeps a new export apart from the cancelled one before it', async () => {
    const first = deferred<never[]>()
    const second = deferred<never[]>()

    mocks.titles.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    mocks.fetch.mockResolvedValue(job('done'))

    const old = runExport({ ...PROJECT, name: 'Old' })

    await vi.waitFor(() => {
      expect(mocks.titles).toHaveBeenCalledTimes(1)
    })

    cancelExport()

    const next = runExport({ ...PROJECT, name: 'New' })

    first.resolve([])
    await old
    expect(useExportRun.getState().isRunning).toBe(true)

    second.resolve([])
    await next

    expect(mocks.start).toHaveBeenCalledTimes(1)
    expect(mocks.start.mock.calls[0]?.[0]).toMatchObject({ project: { name: 'New' } })
    expect(useExportRun.getState().isRunning).toBe(false)
  })

  it('believes the server when a cancel comes too late', async () => {
    mocks.fetch.mockResolvedValueOnce(job('running')).mockResolvedValue(job('done'))

    const run = runExport(PROJECT)

    await vi.waitFor(() => {
      expect(useExportRun.getState().jobId).toBe('job')
    })

    cancelExport()
    await run

    expect(mocks.success).toHaveBeenCalledWith('Export saved')
  })
})

describe('an export the server has trouble with', () => {
  it('goes on when single answers get lost', async () => {
    mocks.fetch
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(job('done'))

    await runExport(PROJECT)

    expect(mocks.error).not.toHaveBeenCalled()
    expect(mocks.success).toHaveBeenCalledWith('Export saved')
  })

  it('offers no second save once the server has dropped the file', async () => {
    const file = { jobId: 'old', name: 'Test', ext: 'gif', isSaved: false } as const

    useExportRun.setState({ lastFile: file })
    mocks.fetch.mockRejectedValue(new ApiError({ status: 404, message: 'Export not found' }))
    await saveExportedFile(file)

    expect(mocks.save).not.toHaveBeenCalled()
    expect(useExportRun.getState().lastFile).toBeNull()
    expect(mocks.toastError).toHaveBeenCalled()
  })
})
