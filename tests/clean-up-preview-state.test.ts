import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  canRedoPreview,
  canUndoPreview,
  type CleanUpPreviewResult,
  createTrailingDebounce,
  EMPTY_CLEAN_UP_PREVIEW_STACK,
  pushPreviewResult,
  redoPreview,
  replacePreviewResult,
  undoPreview,
} from '@/features/tools/clean-up/clean-up-preview-state'

function resultAt(token: string): CleanUpPreviewResult {
  return {
    workingToken: token,
    url: `/api/tools/clean-up/preview?token=${token}`,
    width: 64,
    height: 64,
    base: null,
    mask: 'data:image/png;base64,AAAA',
  }
}

describe('preview result stack', () => {
  it('pushes results and steps back and forward', () => {
    const first = pushPreviewResult(EMPTY_CLEAN_UP_PREVIEW_STACK, resultAt('a_0'))
    const second = pushPreviewResult(first, resultAt('a_1'))

    expect(second.index).toBe(1)
    expect(canUndoPreview(second)).toBe(true)
    expect(canRedoPreview(second)).toBe(false)

    const back = undoPreview(second)

    expect(back.index).toBe(0)
    expect(canRedoPreview(back)).toBe(true)

    const forward = redoPreview(back)

    expect(forward.index).toBe(1)
  })

  it('drops the redo branch when a new result lands after undo', () => {
    const first = pushPreviewResult(EMPTY_CLEAN_UP_PREVIEW_STACK, resultAt('a_0'))
    const second = pushPreviewResult(first, resultAt('a_1'))
    const back = undoPreview(second)
    const branched = pushPreviewResult(back, resultAt('a_2'))

    expect(
      branched.results.map((entry) => {
        return entry.workingToken
      }),
    ).toEqual(['a_0', 'a_2'])

    expect(branched.index).toBe(1)
  })

  it('replaces the visible result on an engine rerun', () => {
    const first = pushPreviewResult(EMPTY_CLEAN_UP_PREVIEW_STACK, resultAt('a_0'))
    const second = pushPreviewResult(first, resultAt('a_1'))
    const replaced = replacePreviewResult(second, resultAt('a_2'))

    expect(
      replaced.results.map((entry) => {
        return entry.workingToken
      }),
    ).toEqual(['a_0', 'a_2'])

    expect(replaced.index).toBe(1)
  })
})

describe('trailing debounce', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('runs only the last task after the delay', () => {
    const debounce = createTrailingDebounce(300)
    const first = vi.fn()
    const second = vi.fn()

    debounce.schedule(first)
    vi.advanceTimersByTime(200)
    debounce.schedule(second)
    vi.advanceTimersByTime(299)

    expect(first).not.toHaveBeenCalled()
    expect(second).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1)

    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('drops a pending task on cancel', () => {
    const debounce = createTrailingDebounce(300)
    const task = vi.fn()

    debounce.schedule(task)
    debounce.cancel()
    vi.advanceTimersByTime(300)

    expect(task).not.toHaveBeenCalled()
  })
})
