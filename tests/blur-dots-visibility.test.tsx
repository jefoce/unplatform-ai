// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useBlurPreviewStore } from '@/features/tools/blur-preview-store'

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
