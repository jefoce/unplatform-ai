// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useBlurPreviewVisibility } from '@/features/generator/generate/use-blur-preview-visibility'
import {
  blurPreviewCacheKey,
  clearBlurPreviewCache,
  previewRequestOf,
} from '@/features/tools/blur-preview-cache'
import { useBlurPreview } from '@/features/tools/use-blur-preview'

const { previewBlur } = vi.hoisted(() => {
  return { previewBlur: vi.fn() }
})

vi.mock('@/lib/api/tools', () => {
  return { previewBlur }
})

const SETTLE_MS = 300
const THROTTLE_MS = 60
const HIDE_DELAY_MS = 300

const RECORD_ID = '11111111-1111-4111-8111-111111111111'
const VERSION_ID = '22222222-2222-4222-8222-222222222222'
const OTHER_VERSION = '33333333-3333-4333-8333-333333333333'

function renderPreview(strength: number) {
  return renderHook(
    (props: { strength: number }) => {
      return useBlurPreview({
        recordId: RECORD_ID,
        uploadId: null,
        attempt: 0,
        versionId: VERSION_ID,
        strength: props.strength,
        focus: null,
        isOpen: true,
        isKeepPrevious: true,
        isPublish: false,
      })
    },
    { initialProps: { strength } },
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  previewBlur.mockReset()
  previewBlur.mockResolvedValue({ image: 'data:image/png;base64,preview' })
  clearBlurPreviewCache()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('blur preview visibility', () => {
  it('keeps the preview for the hide delay and drops it after', () => {
    const { result } = renderHook(() => {
      return useBlurPreviewVisibility()
    })

    act(() => {
      result.current.show()
    })

    expect(result.current.isVisible).toBe(true)

    act(() => {
      result.current.hideSoon()
    })

    act(() => {
      vi.advanceTimersByTime(HIDE_DELAY_MS - 1)
    })

    expect(result.current.isVisible).toBe(true)

    act(() => {
      vi.advanceTimersByTime(1)
    })

    expect(result.current.isVisible).toBe(false)
  })

  it('hides at once on Escape', () => {
    const { result } = renderHook(() => {
      return useBlurPreviewVisibility()
    })

    act(() => {
      result.current.show()
      result.current.hideSoon()
      result.current.hideNow()
    })

    expect(result.current.isVisible).toBe(false)

    act(() => {
      vi.advanceTimersByTime(HIDE_DELAY_MS)
    })

    expect(result.current.isVisible).toBe(false)
  })
})

describe('blur preview cache key', () => {
  it('changes with the source version, strength and focus', () => {
    const base = {
      recordId: RECORD_ID,
      uploadId: null,
      versionId: VERSION_ID,
      strength: 40,
      focus: null,
    }

    expect(blurPreviewCacheKey({ ...base, versionId: OTHER_VERSION })).not.toBe(
      blurPreviewCacheKey(base),
    )

    expect(blurPreviewCacheKey({ ...base, strength: 41 })).not.toBe(blurPreviewCacheKey(base))
    expect(blurPreviewCacheKey({ ...base, focus: 30 })).not.toBe(blurPreviewCacheKey(base))

    expect(blurPreviewCacheKey({ ...base, recordId: OTHER_VERSION })).not.toBe(
      blurPreviewCacheKey(base),
    )
  })

  it('serves a resolved key without another request', async () => {
    const first = renderPreview(40)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SETTLE_MS)
    })

    expect(previewBlur).toHaveBeenCalledTimes(1)

    first.unmount()

    const second = renderPreview(40)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SETTLE_MS)
    })

    expect(previewBlur).toHaveBeenCalledTimes(1)
    expect(second.result.current.image).toBe('data:image/png;base64,preview')
    expect(second.result.current.isRunning).toBe(false)
  })
})

describe('blur preview throttling', () => {
  it('bounds the frames of a rapid strength drag and ends on the last value', async () => {
    const { result, rerender } = renderPreview(20)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1)
    })

    for (const strength of [30, 40, 50, 60, 80]) {
      rerender({ strength })

      await act(async () => {
        await vi.advanceTimersByTimeAsync(50)
      })
    }

    await act(async () => {
      await vi.advanceTimersByTimeAsync(THROTTLE_MS)
    })

    const calls = previewBlur.mock.calls.length

    expect(calls).toBeGreaterThanOrEqual(2)
    expect(calls).toBeLessThanOrEqual(6)
    expect(previewBlur.mock.calls[calls - 1]?.[0]).toMatchObject({ strength: 80 })
    expect(result.current.image).toBe('data:image/png;base64,preview')
  })

  it('keeps the last preview under the spinner while the next one loads', async () => {
    const { result, rerender } = renderPreview(20)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SETTLE_MS)
    })

    expect(result.current.image).toBe('data:image/png;base64,preview')

    const next = Promise.withResolvers<{ image: string }>()

    previewBlur.mockReturnValueOnce(next.promise)
    rerender({ strength: 80 })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SETTLE_MS)
    })

    expect(result.current.isRunning).toBe(true)
    expect(result.current.image).toBe('data:image/png;base64,preview')

    expect(result.current.image).toBe('data:image/png;base64,preview')

    await act(async () => {
      next.resolve({ image: 'data:image/png;base64,next' })
      await next.promise
    })

    expect(result.current.image).toBe('data:image/png;base64,next')
    expect(result.current.isRunning).toBe(false)
  })
})

describe('blur upload preview cache', () => {
  const uploadBase = {
    recordId: null,
    uploadId: '22222222-2222-4222-9222-222222222222',
    versionId: null,
    strength: 40,
    focus: null,
    maxSide: 512,
  }

  it('keeps upload previews apart from record previews and other uploads', () => {
    const uploadKey = blurPreviewCacheKey(uploadBase)

    expect(uploadKey).not.toBe(
      blurPreviewCacheKey({ ...uploadBase, recordId: RECORD_ID, uploadId: null }),
    )

    expect(uploadKey).not.toBe(
      blurPreviewCacheKey({ ...uploadBase, uploadId: '33333333-3333-4333-8333-333333333333' }),
    )

    expect(blurPreviewCacheKey({ ...uploadBase, strength: 41 })).not.toBe(uploadKey)
  })

  it('builds an upload request without a record id', () => {
    expect(previewRequestOf(uploadBase)).toEqual({
      uploadId: uploadBase.uploadId,
      strength: 40,
      maxSide: 512,
    })
  })
})
