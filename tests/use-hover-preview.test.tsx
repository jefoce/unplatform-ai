// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useHoverPreview } from '@/lib/use-hover-preview'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('useHoverPreview', () => {
  it('keeps the preview across the gap between two rows', () => {
    const onClear = vi.fn()

    const { result } = renderHook(() => {
      return useHoverPreview(onClear)
    })

    act(() => {
      result.current.hold()
      result.current.release()
    })

    act(() => {
      vi.advanceTimersByTime(80)
      result.current.hold()
    })

    act(() => {
      vi.advanceTimersByTime(500)
    })

    expect(onClear).not.toHaveBeenCalled()

    act(() => {
      result.current.release()
    })

    act(() => {
      vi.advanceTimersByTime(120)
    })

    expect(onClear).toHaveBeenCalledTimes(1)
  })

  it('clears after the grace period with no row hovered', () => {
    const onClear = vi.fn()

    const { result } = renderHook(() => {
      return useHoverPreview(onClear)
    })

    act(() => {
      result.current.release()
    })

    act(() => {
      vi.advanceTimersByTime(119)
    })

    expect(onClear).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(1)
    })

    expect(onClear).toHaveBeenCalledTimes(1)
  })
})
