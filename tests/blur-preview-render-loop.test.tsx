// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { clearBlurPreviewCache } from '@/features/tools/blur-preview-cache'
import { useBlurPreview } from '@/features/tools/use-blur-preview'

const { previewBlur } = vi.hoisted(() => {
  return { previewBlur: vi.fn() }
})

vi.mock('@/lib/api/tools', () => {
  return { previewBlur }
})

const RECORD_ID = '11111111-1111-4111-8111-111111111111'
const VERSION_ID = '22222222-2222-4222-8222-222222222222'
const THROTTLE_MS = 60
const DRAG_MS = 1_000
const DRAG_STEP_MS = 20
const MAX_RENDERS = Math.ceil(DRAG_MS / THROTTLE_MS) + 1
const MIN_DRAG_RENDERS = 10

interface StrengthProps {
  strength: number
}

function renderPreview(strength: number) {
  return renderHook(
    (props: StrengthProps) => {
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

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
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

describe('blur preview render loop', () => {
  it('renders the first frame without waiting', () => {
    renderPreview(40)

    expect(previewBlur).toHaveBeenCalledTimes(1)
    expect(previewBlur.mock.calls[0]?.[0]).toMatchObject({ strength: 40 })
  })

  it('renders at most once per throttle window through a one second drag', async () => {
    const { rerender } = renderPreview(40)

    await advance(1)

    let strength = 40

    for (let elapsed = 0; elapsed < DRAG_MS; elapsed += DRAG_STEP_MS) {
      strength += 1
      rerender({ strength })
      await advance(DRAG_STEP_MS)
    }

    await advance(THROTTLE_MS)

    const calls = previewBlur.mock.calls.length

    expect(calls).toBeGreaterThanOrEqual(MIN_DRAG_RENDERS)
    expect(calls).toBeLessThanOrEqual(MAX_RENDERS)
    expect(previewBlur.mock.calls[calls - 1]?.[0]).toMatchObject({ strength })
  })

  it('skips a frame when the value moved by less than one', async () => {
    const { rerender } = renderPreview(40)

    await advance(100)
    rerender({ strength: 40.4 })
    await advance(100)
    rerender({ strength: 40.8 })
    await advance(100)

    expect(previewBlur).toHaveBeenCalledTimes(1)

    rerender({ strength: 41.2 })
    await advance(THROTTLE_MS)

    expect(previewBlur).toHaveBeenCalledTimes(2)
  })

  it('renders the last value once the in-flight frame lands', async () => {
    const first = Promise.withResolvers<{ image: string }>()

    previewBlur.mockReturnValueOnce(first.promise)

    const { rerender } = renderPreview(40)

    rerender({ strength: 42 })
    await advance(THROTTLE_MS)
    rerender({ strength: 46 })
    await advance(THROTTLE_MS)

    expect(previewBlur).toHaveBeenCalledTimes(1)

    await act(async () => {
      first.resolve({ image: 'data:image/png;base64,first' })
      await first.promise
    })

    await advance(THROTTLE_MS)

    expect(previewBlur).toHaveBeenCalledTimes(2)
    expect(previewBlur.mock.calls[1]?.[0]).toMatchObject({ strength: 46 })
  })
})
