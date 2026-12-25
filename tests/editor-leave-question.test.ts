import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditorProject } from '@/core/editor/types'
import { useEditorStore } from '@/features/editor/editor-store'
import { createProject, useOpening } from '@/features/editor/open-project'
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

/** A failed save of "A edited", and the question right after it. */
async function askAfterFailure(): Promise<(shouldDiscard: boolean) => Promise<void>> {
  const answer = deferred<boolean>()

  useEditorStore.getState().load(fresh('A'))
  await saveNow()
  rename('A edited')
  mocks.save.mockRejectedValueOnce(new Error('disk full'))
  mocks.confirm.mockReturnValueOnce(answer.promise)

  const leaving = createProject()

  await vi.waitFor(() => {
    expect(mocks.confirm).toHaveBeenCalled()
  })

  mocks.save.mockClear()

  return async (shouldDiscard) => {
    answer.resolve(shouldDiscard)
    await leaving
  }
}

describe('while the question about unsaved changes is open', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('writes nothing that may be discarded, also when the disk works again', async () => {
    const answer = await askAfterFailure()

    await vi.advanceTimersByTimeAsync(6000)
    // The window going to the back saves too.
    expect(await saveNow()).toBe(false)
    await answer(true)
    await vi.advanceTimersByTimeAsync(6000)

    expect(savedNames()).toEqual([])
    expect(openName()).toBe('Untitled')
  })

  it('saves soon after the person stays', async () => {
    const answer = await askAfterFailure()

    await vi.advanceTimersByTimeAsync(6000)
    await answer(false)
    await vi.advanceTimersByTimeAsync(1000)

    expect(savedNames()).toEqual(['A edited'])
    expect(openName()).toBe('A edited')
  })

  it('still saves a newer change, which the question was not about', async () => {
    const answer = await askAfterFailure()

    rename('A newer')
    await answer(true)

    expect(savedNames()).toEqual(['A newer'])
    expect(openName()).toBe('Untitled')
  })

  it('does not ask when a save that was already running succeeds', async () => {
    const second = deferred<unknown>()

    useEditorStore.getState().load(fresh('A'))
    await saveNow()
    rename('A edited')

    mocks.save.mockRejectedValueOnce(new Error('disk full')).mockReturnValueOnce(second.promise)

    const leaving = createProject()

    // The window goes to the back at the same moment.
    void saveNow()

    await vi.waitFor(() => {
      expect(mocks.save).toHaveBeenCalledTimes(2)
    })

    second.resolve({})
    await leaving

    expect(mocks.confirm).not.toHaveBeenCalled()
    expect(openName()).toBe('Untitled')
  })
})

/** New is pressed twice before the first write fails. */
async function pressTwice(): Promise<(shouldDiscard: boolean) => Promise<void>> {
  const writing = deferred<unknown>()
  const answer = deferred<boolean>()

  useEditorStore.getState().load(fresh('A'))
  await saveNow()
  rename('A edited')
  mocks.save.mockReturnValueOnce(writing.promise).mockRejectedValueOnce(new Error('disk full'))
  mocks.confirm.mockReturnValue(answer.promise)

  const both = Promise.all([createProject(), createProject()])

  await vi.waitFor(() => {
    expect(mocks.save).toHaveBeenCalled()
  })

  writing.reject(new Error('disk full'))

  await vi.waitFor(() => {
    expect(mocks.confirm).toHaveBeenCalled()
  })

  mocks.save.mockReset().mockResolvedValue({})
  await vi.advanceTimersByTimeAsync(6000)

  return async (shouldDiscard) => {
    answer.resolve(shouldDiscard)
    await both
    await vi.advanceTimersByTimeAsync(6000)
  }
}

describe('two switches at once', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('ask once, and a discarded change never reaches the disk', async () => {
    const answer = await pressTwice()

    expect(savedNames()).toEqual([])
    await answer(true)

    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(savedNames()).toEqual([])
    expect(openName()).toBe('Untitled')
  })

  it('ask once, and staying saves the change once', async () => {
    const answer = await pressTwice()

    await answer(false)

    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(savedNames()).toEqual(['A edited'])
    expect(openName()).toBe('A edited')
  })
})
