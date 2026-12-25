// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

import type { UploadItem } from '@/core/schemas/upload-item'
import { useHandoffs } from '@/features/editor/use-handoffs'
import { type SceneRequest, useSceneBuilderStore } from '@/features/shared/scene-builder-store'
import { sendUploadToTimeline, useTimelineHandoff } from '@/features/shared/timeline-handoff'
import { currentWorkspaceTab, setWorkspaceTab } from '@/features/shared/use-workspace-tab'

import { deferred } from './helpers/deferred'

const mocks = vi.hoisted(() => {
  return {
    add: vi.fn(),
    output: vi.fn(),
    error: vi.fn(),
    fetch: vi.fn(),
    info: vi.fn(),
    ProjectChanged: class extends Error {},
    project: { id: 'A' },
  }
})

vi.mock('@/features/editor/new-items', () => {
  return {
    addUpload: mocks.add,
    openProjectId: () => {
      return mocks.project.id
    },
    ProjectChangedError: mocks.ProjectChanged,
  }
})

vi.mock('@/features/editor/output-upload', () => {
  return { outputUpload: mocks.output }
})

vi.mock('@/lib/api/uploads', () => {
  return { fetchUploads: mocks.fetch }
})

vi.mock('@/lib/notify', () => {
  return { toastError: mocks.error }
})

vi.mock('sonner', () => {
  return { toast: { info: mocks.info } }
})

const CLIP = { id: 'clip', kind: 'video', originalName: 'file.mp4' } as UploadItem
const REOPEN: SceneRequest = { purpose: 'timeline', source: { kind: 'new', mode: 'clip' } }

/** The real one refuses when another project is open by now. */
function addTo(_upload: UploadItem, place: { projectId?: string }): Promise<void> {
  if (place.projectId !== mocks.project.id) {
    return Promise.reject(new mocks.ProjectChanged())
  }

  return Promise.resolve()
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.project.id = 'A'
  mocks.add.mockImplementation(addTo)
  mocks.fetch.mockResolvedValue([CLIP])
  useTimelineHandoff.setState({ waiting: [] })
  useSceneBuilderStore.setState({ request: null })
  setWorkspaceTab('video')
})

it('adds a finished file once, when a project is open', async () => {
  sendUploadToTimeline({ uploadId: 'clip', label: 'Scene 1' })
  expect(currentWorkspaceTab()).toBe('timeline')

  const { rerender } = renderHook(useHandoffs, { initialProps: false })

  expect(mocks.fetch).not.toHaveBeenCalled()
  rerender(true)

  await waitFor(() => {
    expect(mocks.add).toHaveBeenCalledExactlyOnceWith(
      { ...CLIP, originalName: 'Scene 1' },
      { projectId: 'A' },
    )
  })

  expect(useTimelineHandoff.getState().waiting).toEqual([])
})

it('never adds to a project that was opened while the file was looked up', async () => {
  const lookup = deferred<UploadItem[]>()

  mocks.fetch.mockReturnValue(lookup.promise)
  sendUploadToTimeline({ uploadId: 'clip', label: 'Scene 1' })
  renderHook(useHandoffs, { initialProps: true })

  mocks.project.id = 'B'
  setWorkspaceTab('image')
  lookup.resolve([CLIP])

  // It asks instead, and leaves the tab alone.
  await waitFor(() => {
    expect(mocks.info).toHaveBeenCalledOnce()
  })

  expect(mocks.add).toHaveBeenCalledExactlyOnceWith(expect.anything(), { projectId: 'A' })
  await expect(mocks.add.mock.results[0]?.value).rejects.toThrow()
  expect(currentWorkspaceTab()).toBe('image')
})

it('opens the scene of a missing file, but not over another project', async () => {
  mocks.fetch.mockResolvedValue([])
  sendUploadToTimeline({ uploadId: 'clip', label: 'Scene 1', reopen: REOPEN })
  renderHook(useHandoffs, { initialProps: true })

  await waitFor(() => {
    expect(useSceneBuilderStore.getState().request).toEqual(REOPEN)
  })

  expect(mocks.error).not.toHaveBeenCalled()
  useSceneBuilderStore.setState({ request: null })

  const lookup = deferred<UploadItem[]>()

  mocks.fetch.mockReturnValue(lookup.promise)
  sendUploadToTimeline({ uploadId: 'clip', label: 'Scene 1', reopen: REOPEN })

  await waitFor(() => {
    expect(mocks.fetch).toHaveBeenCalledTimes(2)
  })

  mocks.project.id = 'B'
  lookup.resolve([])

  await waitFor(() => {
    expect(mocks.error).toHaveBeenCalledOnce()
  })

  expect(useSceneBuilderStore.getState().request).toBeNull()
  expect(mocks.add).not.toHaveBeenCalled()
})
