import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EditorProject } from '@/core/editor/types'
import { useEditorStore } from '@/features/editor/editor-store'
import { createProject, openProject, useOpening } from '@/features/editor/open-project'
import { saveNow } from '@/features/editor/project-saver'

import { type Deferred, deferred } from './helpers/deferred'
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

/** `loading` is the request for the project picked while the question was open. */
interface OpenQuestion {
  loading: Deferred<unknown>
  answer: (shouldDiscard: boolean) => Promise<void>
}

function answerOf(name: string): unknown {
  return { project: fresh(name), missingRefs: [] }
}

/** New asks about "A edited". Then B is picked, and the disk works again. */
async function pickDuringQuestion(): Promise<OpenQuestion> {
  const loading = deferred<unknown>()
  const decision = deferred<boolean>()

  mocks.save.mockRejectedValueOnce(new Error('disk full'))
  mocks.fetch.mockReturnValueOnce(loading.promise)
  mocks.confirm.mockReturnValueOnce(decision.promise)
  void createProject()

  await vi.waitFor(() => {
    expect(mocks.confirm).toHaveBeenCalled()
  })

  mocks.save.mockReset().mockResolvedValue({})
  void openProject('B')

  return {
    loading,
    answer: async (shouldDiscard) => {
      decision.resolve(shouldDiscard)
      await later()
    },
  }
}

/** Longer than every wait of the saver. */
async function later(): Promise<void> {
  await vi.advanceTimersByTimeAsync(6000)
}

beforeEach(async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  useEditorStore.getState().load(fresh('A'))
  await saveNow()
  rename('A edited')
})

afterEach(() => {
  vi.useRealTimers()
})

describe('a project picked while the question is open', () => {
  it('opens after a discard, without a save', async () => {
    const { loading, answer } = await pickDuringQuestion()

    await answer(true)
    loading.resolve(answerOf('B'))
    await later()

    expect(mocks.confirm).toHaveBeenCalledTimes(1)
    expect(savedNames()).toEqual([])
    expect(openName()).toBe('B')
  })

  it('leaves the change alive when it does not load after a discard', async () => {
    const { loading, answer } = await pickDuringQuestion()

    await answer(true)
    loading.reject(new Error('gone'))
    await later()

    expect(savedNames()).toEqual(['A edited'])
    expect(openName()).toBe('A edited')
  })

  it('does not open after the person chose to stay', async () => {
    const { loading, answer } = await pickDuringQuestion()

    await answer(false)
    loading.resolve(answerOf('B'))
    await later()

    expect(savedNames()).toEqual(['A edited'])
    expect(openName()).toBe('A edited')
  })

  it('opens when it is picked again after staying', async () => {
    const { answer } = await pickDuringQuestion()

    await answer(false)
    mocks.fetch.mockResolvedValueOnce(answerOf('B again'))
    await openProject('B')

    expect(openName()).toBe('B again')
  })

  it('does not end the pause on saving by failing before the answer', async () => {
    const { loading, answer } = await pickDuringQuestion()

    loading.reject(new Error('gone'))
    await later()
    expect(savedNames()).toEqual([])

    await answer(true)
    expect(savedNames()).toEqual(['A edited'])
    expect(openName()).toBe('A edited')
  })
})

describe('an old request that hangs', () => {
  it('neither keeps a change off the disk nor opens its project later', async () => {
    const old = deferred<unknown>()

    mocks.fetch.mockReturnValueOnce(old.promise)
    void openProject('X')

    const { loading, answer } = await pickDuringQuestion()

    await answer(true)
    loading.reject(new Error('gone'))
    await later()

    expect(savedNames()).toEqual(['A edited'])
    expect(await saveNow()).toBe(true)

    old.resolve(answerOf('X'))
    await later()
    expect(openName()).toBe('A edited')
  })
})
