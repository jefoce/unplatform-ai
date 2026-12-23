// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { clearBlurPreviewCache } from '@/features/tools/blur-preview-cache'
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

const RECORD_ID = '11111111-1111-4111-8111-111111111111'
const VERSION_ID = '22222222-2222-4222-8222-222222222222'
const THROTTLE_MS = 60

interface TargetProps {
  versionId: string
  strength: number
}

function renderPreview(strength: number) {
  return renderHook(
    (props: TargetProps) => {
      return useBlurPreview({
        recordId: RECORD_ID,
        uploadId: null,
        attempt: 0,
        versionId: props.versionId,
        strength: props.strength,
        focus: null,
        isOpen: true,
      })
    },
    { initialProps: { versionId: VERSION_ID, strength } },
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  previewBlur.mockReset()
  useBlurPreviewStore.getState().clear()
  clearBlurPreviewCache()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('blur preview throttle cache', () => {
  it('paints the trailing cached value after a late throttled frame lands', async () => {
    previewBlur.mockResolvedValueOnce({ image: 'data:image/png;base64,cached' })

    const { rerender } = renderPreview(41)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(THROTTLE_MS)
    })

    expect(useBlurPreviewStore.getState().image).toBe('data:image/png;base64,cached')

    const late = Promise.withResolvers<PreviewResponse>()

    previewBlur.mockReturnValueOnce(late.promise)

    rerender({ versionId: VERSION_ID, strength: 42 })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })

    expect(previewBlur).toHaveBeenCalledTimes(2)

    rerender({ versionId: VERSION_ID, strength: 41 })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })

    await act(async () => {
      late.resolve({ image: 'data:image/png;base64,late' })
      await late.promise
    })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(THROTTLE_MS)
    })

    expect(useBlurPreviewStore.getState().image).toBe('data:image/png;base64,cached')
  })
})
