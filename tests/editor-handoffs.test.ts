import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'
import { addPathsToTimeline } from '@/features/editor/add-files'
import { useEditorStore } from '@/features/editor/editor-store'
import { addUpload, ProjectChangedError } from '@/features/editor/new-items'
import { useOpening } from '@/features/editor/open-project'

import { deferred } from './helpers/deferred'
import { editorProject } from './helpers/editor-project'

const mocks = vi.hoisted(() => {
  return { source: vi.fn(), link: vi.fn(), error: vi.fn() }
})

vi.mock('@/lib/api/editor', () => {
  return { fetchEditorSource: mocks.source }
})

vi.mock('@/features/shared/link-dropped', () => {
  return { linkDroppedPaths: mocks.link }
})

vi.mock('@/lib/notify', () => {
  return { toastError: mocks.error }
})

const UPLOAD: UploadItem = {
  id: 'a',
  source: 'file',
  kind: 'video',
  mime: 'video/mp4',
  ext: '.mp4',
  originalName: 'a.mp4',
  sizeBytes: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
}

const INFO = { hasAudio: false, durationSec: 2, width: 1920, height: 1080, peaks: [] }
const OTHER = { ...editorProject([]), id: '33333333-3333-4333-8333-333333333333' }

function clipCount(): number | undefined {
  return useEditorStore.getState().project?.clips.length
}

beforeEach(() => {
  mocks.source.mockReset().mockResolvedValue(INFO)
  useEditorStore.getState().load(editorProject([]))
})

describe('adding an item to the open project', () => {
  it('works while that project stays open', async () => {
    await addUpload(UPLOAD)

    expect(clipCount()).toBe(1)
  })

  it('never puts it into a project that was opened meanwhile', async () => {
    const info = deferred<typeof INFO>()

    mocks.source.mockReturnValue(info.promise)

    const adding = addUpload(UPLOAD)

    useEditorStore.getState().load(OTHER)
    info.resolve(INFO)

    await expect(adding).rejects.toBeInstanceOf(ProjectChangedError)
    expect(clipCount()).toBe(0)
  })

  it('remembers the project from before a slow upload', async () => {
    const projectId = useEditorStore.getState().project?.id

    useEditorStore.getState().load(OTHER)

    await expect(addUpload(UPLOAD, { projectId })).rejects.toBeInstanceOf(ProjectChangedError)
  })
})

describe('dropping files on the timeline', () => {
  beforeEach(() => {
    mocks.error.mockReset()
    mocks.link.mockReset().mockResolvedValue([UPLOAD])
    useOpening.setState({ problem: null })
  })

  it('waits for the first project when the tab is still starting', async () => {
    useEditorStore.getState().load(null)

    const dropping = addPathsToTimeline(['/a.mp4'])

    await Promise.resolve()
    expect(mocks.link).not.toHaveBeenCalled()

    useEditorStore.getState().load(editorProject([]))
    await dropping

    expect(clipCount()).toBe(1)
  })

  it('says so when no project opens', async () => {
    useEditorStore.getState().load(null)

    const dropping = addPathsToTimeline(['/a.mp4'])

    useOpening.setState({ problem: 'gone' })
    await dropping

    expect(mocks.error).toHaveBeenCalledTimes(1)
  })

  it('adds nothing to a project that was opened while the files were linked', async () => {
    const linked = deferred<UploadItem[]>()

    mocks.link.mockReturnValue(linked.promise)

    const dropping = addPathsToTimeline(['/a.mp4'])

    await vi.waitFor(() => {
      expect(mocks.link).toHaveBeenCalled()
    })

    useEditorStore.getState().load(OTHER)
    linked.resolve([UPLOAD])
    await dropping

    expect(clipCount()).toBe(0)
    expect(mocks.error.mock.calls[0]?.[0]).toBeInstanceOf(ProjectChangedError)
  })
})
