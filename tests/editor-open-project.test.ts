import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditorProject } from '@/core/editor/types'
import { useEditorStore } from '@/features/editor/editor-store'
import {
  createProject,
  openFirstProject,
  openProject,
  useOpening,
} from '@/features/editor/open-project'
import { saveNow } from '@/features/editor/project-saver'

import { deferred } from './helpers/deferred'
import { dropUnsaved, fresh, openName, rename } from './helpers/open-project'

const mocks = vi.hoisted(() => {
  return { save: vi.fn(), fetch: vi.fn(), list: vi.fn(), confirm: vi.fn(), error: vi.fn() }
})

vi.mock('@/lib/api/editor', () => {
  return {
    saveEditorProject: mocks.save,
    fetchEditorProject: mocks.fetch,
    fetchEditorProjects: mocks.list,
  }
})

vi.mock('@/lib/notify', () => {
  return { toastError: mocks.error }
})

vi.mock('@/ui/confirm', () => {
  return { confirmAction: mocks.confirm }
})

function savedNames(): string[] {
  return mocks.save.mock.calls.map(([project]) => {
    return (project as EditorProject).name
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  dropUnsaved()
  vi.stubGlobal('window', { location: { search: '' } })
  useEditorStore.getState().load(null)
  useOpening.setState({ problem: null })
  mocks.save.mockResolvedValue({})
})

afterEach(dropUnsaved)

describe('leaving a project with an unsaved change', () => {
  it('stays when the change can not be written, and saves it once that works again', async () => {
    useEditorStore.getState().load(fresh('A'))
    rename('A edited')
    mocks.save.mockRejectedValue(new Error('disk full'))
    mocks.confirm.mockResolvedValue(false)

    await createProject()
    expect(openName()).toBe('A edited')

    mocks.fetch.mockResolvedValue({ project: fresh('Other'), missingRefs: [] })
    await openProject('other')
    expect(openName()).toBe('A edited')
    expect(mocks.error).toHaveBeenCalledTimes(1)

    mocks.save.mockReset().mockResolvedValue({})
    expect(await saveNow()).toBe(true)
    expect(savedNames()).toEqual(['A edited'])
  })

  it('leaves without the change only after a clear yes', async () => {
    useEditorStore.getState().load(fresh('A'))
    rename('A edited')
    mocks.save.mockRejectedValue(new Error('disk full'))
    mocks.confirm.mockResolvedValue(true)

    await createProject()

    expect(openName()).toBe('Untitled')
    expect(await saveNow()).toBe(true)
  })

  it('saves again after a failure even when the change is undone', async () => {
    useEditorStore.getState().load(fresh('A'))
    rename('B')
    mocks.save.mockRejectedValueOnce(new Error('offline'))
    await saveNow()
    rename('C')
    useEditorStore.getState().undo()
    await saveNow()

    expect(openName()).toBe('B')
    expect(savedNames().at(-1)).toBe('B')
  })

  it('tries again on its own', async () => {
    vi.useFakeTimers()
    useEditorStore.getState().load(fresh('A'))
    mocks.save.mockRejectedValueOnce(new Error('offline'))
    rename('A edited')
    await vi.advanceTimersByTimeAsync(600)
    await vi.advanceTimersByTimeAsync(6000)
    vi.useRealTimers()

    expect(savedNames()).toEqual(['A edited', 'A edited'])
  })
})

async function editDuringLoad(): Promise<void> {
  const answer = deferred<unknown>()

  useEditorStore.getState().load(fresh('A'))
  mocks.fetch.mockReturnValue(answer.promise)

  const opening = openProject('B')

  await vi.waitFor(() => {
    expect(mocks.fetch).toHaveBeenCalled()
  })

  rename('A edited late')
  answer.resolve({ project: fresh('B'), missingRefs: [] })
  await opening
}

describe('editing while another project loads', () => {
  it('saves the late change before it switches', async () => {
    await editDuringLoad()

    expect(savedNames()).toEqual(['A edited late'])
    expect(openName()).toBe('B')
  })

  it('asks when the late change can not be written, and stays', async () => {
    mocks.save.mockRejectedValue(new Error('disk full'))
    mocks.confirm.mockResolvedValue(false)
    await editDuringLoad()

    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(openName()).toBe('A edited late')
  })

  it('writes a change that comes while the last one is being saved', async () => {
    const saving = deferred<unknown>()

    useEditorStore.getState().load(fresh('A'))
    rename('one')
    mocks.save.mockReturnValueOnce(saving.promise)

    const leaving = createProject()

    await vi.waitFor(() => {
      expect(mocks.save).toHaveBeenCalled()
    })

    rename('two')
    saving.resolve({})
    await leaving

    expect(savedNames()).toEqual(['one', 'two'])
    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(openName()).toBe('Untitled')
  })

  it('asks again when the person edits during the question', async () => {
    useEditorStore.getState().load(fresh('A'))
    rename('one')
    mocks.save.mockRejectedValue(new Error('disk full'))

    mocks.confirm
      .mockImplementationOnce(async () => {
        rename('two')

        return true
      })
      .mockResolvedValueOnce(false)

    await createProject()

    expect(openName()).toBe('two')
    mocks.save.mockReset().mockResolvedValue({})
    await saveNow()
    expect(savedNames()).toEqual(['two'])
  })

  it('gives up nothing when the other project does not open', async () => {
    useEditorStore.getState().load(fresh('A'))
    rename('A edited')
    mocks.save.mockRejectedValue(new Error('disk full'))
    mocks.fetch.mockRejectedValue(new Error('gone'))
    await openProject('B')

    expect(mocks.confirm).not.toHaveBeenCalled()
    mocks.save.mockReset().mockResolvedValue({})
    await saveNow()
    expect(savedNames()).toEqual(['A edited'])
  })
})

describe('opening a project', () => {
  it('offers a way on when the first project does not open', async () => {
    vi.stubGlobal('window', { location: { search: '?project=gone' } })
    mocks.fetch.mockRejectedValue(new Error('Project not found'))
    await openFirstProject()

    expect(useOpening.getState().problem).toBe('Project not found')

    await createProject()
    expect(openName()).toBe('Untitled')
    expect(useOpening.getState().problem).toBeNull()
  })

  it('shows the project that was picked last, not the one that answers last', async () => {
    const slow = deferred<unknown>()
    const quick = { project: fresh('Quick'), missingRefs: [] }

    mocks.fetch.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(quick)

    const first = openProject('slow')

    await vi.waitFor(() => {
      expect(mocks.fetch).toHaveBeenCalledTimes(1)
    })

    await openProject('quick')
    slow.resolve({ project: fresh('Slow'), missingRefs: [] })
    await first

    expect(openName()).toBe('Quick')
  })
})
