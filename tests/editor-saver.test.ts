import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditorProject } from '@/core/editor/types'
import { followProject, saveNow } from '@/features/editor/project-saver'

import { editorProject } from './helpers/editor-project'

const saveMock = vi.hoisted(() => {
  return vi.fn<(project: EditorProject) => Promise<EditorProject>>()
})

vi.mock('@/lib/api/editor', () => {
  return { saveEditorProject: saveMock }
})

vi.mock('@/lib/notify', () => {
  return { toastError: vi.fn() }
})

let count = 0

/** A project with an id of its own, because the saver lives as long as the page. */
function freshProject(): EditorProject {
  count += 1

  return { ...editorProject([]), id: `11111111-1111-4111-8111-${String(count).padStart(12, '0')}` }
}

function savedNames(): string[] {
  return saveMock.mock.calls.map(([project]) => {
    return project.name
  })
}

describe('project saver', () => {
  beforeEach(() => {
    vi.useFakeTimers()

    saveMock.mockReset().mockImplementation((project) => {
      return Promise.resolve(project)
    })
  })

  afterEach(async () => {
    await saveNow()
    vi.useRealTimers()
  })

  it('does not save a project that was only opened, and joins quick changes', async () => {
    const project = freshProject()

    followProject(project)
    await vi.advanceTimersByTimeAsync(2000)
    expect(savedNames()).toEqual([])

    followProject({ ...project, name: 'one' })
    followProject({ ...project, name: 'two' })
    await vi.advanceTimersByTimeAsync(600)
    expect(savedNames()).toEqual(['two'])
  })

  it('saves the last change at once when another project opens', async () => {
    const project = freshProject()

    followProject(project)
    followProject({ ...project, name: 'late' })
    followProject(freshProject())
    await vi.advanceTimersByTimeAsync(0)

    expect(savedNames()).toEqual(['late'])
  })

  it('writes an undo that comes while the change is still being saved', async () => {
    const project = freshProject()

    followProject(project)
    followProject({ ...project, name: 'changed' })
    await vi.advanceTimersByTimeAsync(600)
    followProject(project)
    await vi.advanceTimersByTimeAsync(600)

    expect(savedNames()).toEqual(['changed', project.name])
  })

  it('tries a failed save again on the way out', async () => {
    const project = freshProject()

    saveMock.mockRejectedValueOnce(new Error('offline'))
    followProject(project)
    followProject({ ...project, name: 'kept' })
    await vi.advanceTimersByTimeAsync(600)
    await saveNow()

    expect(savedNames()).toEqual(['kept', 'kept'])
  })
})
