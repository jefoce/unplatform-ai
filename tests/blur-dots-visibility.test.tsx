// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BLUR_DOTS_HOLD_MS, useBlurPreviewStore } from '@/features/tools/blur-preview-store'

describe('blur dots visibility', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    useBlurPreviewStore.getState().clear()
  })

  afterEach(() => {
    useBlurPreviewStore.getState().clear()
    vi.useRealTimers()
  })

  it('shows the dots at the live focus', () => {
    useBlurPreviewStore.getState().showDots(31)

    expect(useBlurPreviewStore.getState().isDotsVisible).toBe(true)
    expect(useBlurPreviewStore.getState().dotsFocus).toBe(31)
  })

  it('keeps the dots through the hold after release and drops them at 400 ms', () => {
    useBlurPreviewStore.getState().showDots(31)
    useBlurPreviewStore.getState().hideDotsSoon()

    vi.advanceTimersByTime(BLUR_DOTS_HOLD_MS - 1)
    expect(useBlurPreviewStore.getState().isDotsVisible).toBe(true)

    vi.advanceTimersByTime(1)
    expect(useBlurPreviewStore.getState().isDotsVisible).toBe(false)
  })

  it('cancels a pending hide when the focus is touched again', () => {
    useBlurPreviewStore.getState().showDots(31)
    useBlurPreviewStore.getState().hideDotsSoon()
    useBlurPreviewStore.getState().showDots(44)

    vi.advanceTimersByTime(BLUR_DOTS_HOLD_MS * 2)

    expect(useBlurPreviewStore.getState().isDotsVisible).toBe(true)
    expect(useBlurPreviewStore.getState().dotsFocus).toBe(44)
  })

  it('drops the dots at once for a Blur strength drag', () => {
    useBlurPreviewStore.getState().showDots(31)
    useBlurPreviewStore.getState().hideDots()

    expect(useBlurPreviewStore.getState().isDotsVisible).toBe(false)
  })

  it('resets the dots when the preview unmounts', () => {
    useBlurPreviewStore.getState().showDots(31)
    useBlurPreviewStore.getState().clear()

    expect(useBlurPreviewStore.getState().isDotsVisible).toBe(false)
    expect(useBlurPreviewStore.getState().dotsFocus).toBeNull()
  })
})
