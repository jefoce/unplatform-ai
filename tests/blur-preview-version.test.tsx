// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { clearBlurPreviewCache } from '@/features/tools/blur-preview-cache'
import { useBlurPreviewStore } from '@/features/tools/blur-preview-store'
import { useBlurPreview } from '@/features/tools/use-blur-preview'

interface PreviewResponse {
  image: string
  band?: string
}

interface PendingRequest {
  versionId: string
  resolve: (value: PreviewResponse) => void
}

const { previewBlur } = vi.hoisted(() => {
  return { previewBlur: vi.fn() }
})

vi.mock('@/lib/api/tools', () => {
  return { previewBlur }
})

const DEBOUNCE_MS = 300
const SLOW_SWITCH_MS = 200
const SETTLE_MS = 500

const RECORD_ID = '11111111-1111-4111-8111-111111111111'
const FIRST_VERSION = '22222222-2222-4222-8222-222222222222'
const SECOND_VERSION = '33333333-3333-4333-8333-333333333333'
const THIRD_VERSION = '44444444-4444-4444-8444-444444444444'

function renderPreview(versionId: string | null) {
  return renderHook(
    (props: { versionId: string | null }) => {
      return useBlurPreview({
        recordId: RECORD_ID,
        uploadId: null,
        attempt: 0,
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
  // The resolved preview cache is module scoped, so a test starts cold.
  clearBlurPreviewCache()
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

describe('blur preview slow switch', () => {
  it('sends one preview for the final version when the old one is still in flight', async () => {
    const pending: PendingRequest[] = []

    previewBlur.mockImplementation((request: { versionId: string }) => {
      return new Promise<PreviewResponse>((resolve) => {
        pending.push({ versionId: request.versionId, resolve })
      })
    })

    const versions = [FIRST_VERSION, SECOND_VERSION, THIRD_VERSION] as const
    const { rerender } = renderPreview(versions[0])

    // Each version stays past a fast debounce but under a settled preview.
    for (const versionId of versions.slice(1)) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(SLOW_SWITCH_MS)
      })

      rerender({ versionId })
    }

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SETTLE_MS)
    })

    const requested = previewBlur.mock.calls.map((call) => {
      return (call[0] as { versionId: string }).versionId
    })

    // The renderer fires the leading frame at once, so the first version is
    // requested before the switches start. Only the final switch survives.
    expect(requested).toEqual([FIRST_VERSION, THIRD_VERSION])

    const finalEntry = pending.find((entry) => {
      return entry.versionId === THIRD_VERSION
    })

    expect(finalEntry).toBeDefined()

    for (const entry of pending.filter((item) => {
      return item.versionId !== THIRD_VERSION
    })) {
      await act(async () => {
        entry.resolve({ image: `data:image/png;base64,${entry.versionId}` })
      })
    }

    expect(useBlurPreviewStore.getState().image).toBeNull()

    if (finalEntry !== undefined) {
      await act(async () => {
        finalEntry.resolve({ image: 'data:image/png;base64,final' })
      })
    }

    expect(useBlurPreviewStore.getState().image).toBe('data:image/png;base64,final')
    expect(useBlurPreviewStore.getState().versionId).toBe(THIRD_VERSION)
  })

  it('keeps the cached focus band when a preview is revisited', async () => {
    const first = Promise.withResolvers<PreviewResponse>()
    const second = Promise.withResolvers<PreviewResponse>()
    const band = 'data:image/png;base64,band'

    previewBlur.mockReturnValueOnce(first.promise)
    previewBlur.mockReturnValueOnce(second.promise)

    const { rerender } = renderPreview(FIRST_VERSION)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    })

    await act(async () => {
      first.resolve({ image: 'data:image/png;base64,cached', band })
      await first.promise
    })

    expect(useBlurPreviewStore.getState().band).toBe(band)

    rerender({ versionId: SECOND_VERSION })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    })

    await act(async () => {
      second.resolve({ image: 'data:image/png;base64,other' })
      await second.promise
    })

    rerender({ versionId: FIRST_VERSION })

    expect(useBlurPreviewStore.getState().image).toBe('data:image/png;base64,cached')
    expect(useBlurPreviewStore.getState().band).toBe(band)
  })
})

describe('blur preview cover', () => {
  it('previews the record cover when no edit version exists', async () => {
    const response = Promise.withResolvers<PreviewResponse>()

    previewBlur.mockReturnValueOnce(response.promise)

    renderPreview(null)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    })

    expect(previewBlur).toHaveBeenCalledTimes(1)

    expect(previewBlur.mock.calls[0]?.[0]).toMatchObject({
      recordId: RECORD_ID,
      versionId: null,
    })

    await act(async () => {
      response.resolve({ image: 'data:image/png;base64,cover' })
      await response.promise
    })

    expect(useBlurPreviewStore.getState().image).toBe('data:image/png;base64,cover')
    expect(useBlurPreviewStore.getState().versionId).toBeNull()
  })
})
