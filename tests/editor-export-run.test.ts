import '@/features/editor/export/export-job'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useEditorStore } from '@/features/editor/editor-store'
import {
  cancelExport,
  runExport,
  saveElsewhere,
  useExportRun,
} from '@/features/editor/export/run-export'
import { useTimelineExportJob } from '@/features/shared/timeline-export-job'

import { deferred } from './helpers/deferred'
import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const mocks = vi.hoisted(() => {
  return {
    start: vi.fn(),
    fetch: vi.fn(),
    cancel: vi.fn(),
    save: vi.fn(),
    choose: vi.fn(),
    download: vi.fn(),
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
    saveEditorExport: mocks.save,
  }
})

vi.mock('@/lib/platform', () => {
  return {
    platform: { chooseTimelineTarget: mocks.choose, downloadTimelineExport: mocks.download },
  }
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
  const isSaved = state === 'done'
  const error = isSaved ? null : 'No room on the disk'

  return { id: 'job', state, percent: 50, isSaved, keptFile: null, error, elapsedMs: 1 }
}

beforeEach(() => {
  vi.stubGlobal('document', { fonts: { ready: Promise.resolve() } })
  vi.clearAllMocks()
  mocks.titles.mockResolvedValue([])
  mocks.start.mockResolvedValue(job('running'))
  mocks.choose.mockResolvedValue({ path: '/tmp/Trip.mp4' })
  mocks.save.mockResolvedValue(job('done'))
  mocks.cancel.mockResolvedValue(job('cancelled'))
  useExportRun.setState({ isRunning: false, name: '', percent: 0, jobId: null, unsaved: null })
})

describe('running an export', () => {
  it('asks for the place first and then saves by itself', async () => {
    mocks.fetch.mockResolvedValue(job('done'))
    await runExport(PROJECT)

    expect(mocks.choose).toHaveBeenCalledExactlyOnceWith({ name: 'Test', format: 'mp4' })
    expect(mocks.start.mock.calls[0]?.[0]).toMatchObject({ savePath: '/tmp/Trip.mp4' })
    expect(mocks.success).toHaveBeenCalledWith('Trip.mp4 saved')
    expect(useExportRun.getState()).toMatchObject({ isRunning: false, unsaved: null })
  })

  it('renders nothing when the dialog is closed', async () => {
    mocks.choose.mockResolvedValue(null)
    await runExport(PROJECT)

    expect(mocks.start).not.toHaveBeenCalled()
    expect(useExportRun.getState().isRunning).toBe(false)
  })

  it('downloads the file where no save dialog exists', async () => {
    mocks.choose.mockResolvedValue({ path: null })
    mocks.fetch.mockResolvedValue({ ...job('done'), isSaved: false })
    await runExport(PROJECT)

    expect(mocks.download).toHaveBeenCalledWith('job')
    expect(mocks.success).toHaveBeenCalledWith('Test.mp4 saved')
  })

  it('offers another place when the first one could not be written to', async () => {
    mocks.fetch.mockResolvedValue({ ...job('done'), isSaved: false, error: 'No such folder' })
    await runExport(PROJECT)

    const { unsaved } = useExportRun.getState()

    expect(mocks.toastError).toHaveBeenCalledWith('No such folder')
    expect(unsaved).toMatchObject({ jobId: 'job' })

    if (unsaved) {
      await saveElsewhere(unsaved)
    }

    expect(mocks.save).toHaveBeenCalledWith('job', '/tmp/Trip.mp4')
    expect(useExportRun.getState().unsaved).toBeNull()
  })

  it('is in Jobs only while it runs', async () => {
    const answer = deferred<unknown>()

    mocks.fetch.mockReturnValueOnce(answer.promise)

    const run = runExport(PROJECT)

    await vi.waitFor(() => {
      expect(useTimelineExportJob.getState().job).toMatchObject({ title: 'Trip.mp4', percent: 0 })
    })

    answer.resolve(job('done'))
    await run
    expect(useTimelineExportJob.getState().job).toBeNull()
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

    await vi.waitFor(() => {
      expect(mocks.titles).toHaveBeenCalledTimes(2)
    })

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

    expect(mocks.success).toHaveBeenCalledWith('Trip.mp4 saved')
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
    expect(mocks.success).toHaveBeenCalledWith('Trip.mp4 saved')
  })
})
