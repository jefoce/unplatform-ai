// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useBlurPreviewStore } from '@/features/tools/blur-preview-store'
import { useBlurPreview } from '@/features/tools/use-blur-preview'

interface PreviewResponse {
  image: string
}

const { previewBlur } = vi.hoisted(() => {
  return { previewBlur: vi.fn() }
})

vi.mock('@/lib/api/tools', () => {
  return { previewBlur }
})

const DEBOUNCE_MS = 150

const RECORD_ID = '11111111-1111-4111-8111-111111111111'
const FIRST_VERSION = '22222222-2222-4222-8222-222222222222'
const SECOND_VERSION = '33333333-3333-4333-8333-333333333333'

function renderPreview(versionId: string) {
  return renderHook(
    (props: { versionId: string }) => {
      return useBlurPreview({
        recordId: RECORD_ID,
        versionId: props.versionId,
        strength: 40,
        focus: null,
        isOpen: true,
      })
    },
    { initialProps: { versionId } },
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  previewBlur.mockReset()
  useBlurPreviewStore.getState().clear()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('blur preview version race', () => {
  it('clears the shown preview at once when the version changes', async () => {
    const first = Promise.withResolvers<PreviewResponse>()

    previewBlur.mockReturnValueOnce(first.promise)

    const { rerender } = renderPreview(FIRST_VERSION)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    })

    await act(async () => {
      first.resolve({ image: 'data:image/png;base64,first' })
      await first.promise
    })

    expect(useBlurPreviewStore.getState().image).toBe('data:image/png;base64,first')
    expect(useBlurPreviewStore.getState().versionId).toBe(FIRST_VERSION)

    rerender({ versionId: SECOND_VERSION })

    expect(useBlurPreviewStore.getState().image).toBeNull()
    expect(useBlurPreviewStore.getState().versionId).toBeNull()
  })

  it('does not paint a late response for the version it left', async () => {
    const oldResponse = Promise.withResolvers<PreviewResponse>()
    const currentResponse = Promise.withResolvers<PreviewResponse>()

    previewBlur.mockReturnValueOnce(oldResponse.promise)
    previewBlur.mockReturnValueOnce(currentResponse.promise)

    const { rerender } = renderPreview(FIRST_VERSION)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    })

    expect(previewBlur).toHaveBeenCalledTimes(1)

    const oldSignal = previewBlur.mock.calls[0]?.[1] as AbortSignal | undefined

    rerender({ versionId: SECOND_VERSION })

    // The old request resolves before the new one starts.
    await act(async () => {
      oldResponse.resolve({ image: 'data:image/png;base64,old' })
      await oldResponse.promise
    })

    expect(useBlurPreviewStore.getState().image).toBeNull()
    expect(useBlurPreviewStore.getState().versionId).toBeNull()
    expect(oldSignal?.aborted).toBe(true)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    })

    await act(async () => {
      currentResponse.resolve({ image: 'data:image/png;base64,current' })
      await currentResponse.promise
    })

    expect(useBlurPreviewStore.getState().image).toBe('data:image/png;base64,current')
    expect(useBlurPreviewStore.getState().versionId).toBe(SECOND_VERSION)
  })

  it('keeps the final preview when the aborted request settles after it', async () => {
    const first = Promise.withResolvers<PreviewResponse>()
    const second = Promise.withResolvers<PreviewResponse>()

    const firstSettled = first.promise.catch(() => {
      return null
    })

    previewBlur.mockReturnValueOnce(first.promise)
    previewBlur.mockReturnValueOnce(second.promise)

    const { rerender } = renderPreview(FIRST_VERSION)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    })

    expect(previewBlur).toHaveBeenCalledTimes(1)

    rerender({ versionId: SECOND_VERSION })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    })

    expect(previewBlur).toHaveBeenCalledTimes(2)

    await act(async () => {
      second.resolve({ image: 'data:image/png;base64,current' })
      await second.promise
    })

    await act(async () => {
      first.reject(new DOMException('aborted', 'AbortError'))
      await firstSettled
    })

    expect(useBlurPreviewStore.getState().image).toBe('data:image/png;base64,current')
    expect(useBlurPreviewStore.getState().versionId).toBe(SECOND_VERSION)
    expect(previewBlur).toHaveBeenCalledTimes(2)
  })
})
