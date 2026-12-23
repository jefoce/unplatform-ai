// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { clearBlurPreviewCache } from '@/features/tools/blur-preview-cache'
import { missingModelBodyOf } from '@/features/tools/open-missing-models'
import { useBlurPreview } from '@/features/tools/use-blur-preview'
import { ApiError } from '@/lib/fetcher'

const { previewBlur } = vi.hoisted(() => {
  return { previewBlur: vi.fn() }
})

vi.mock('@/lib/api/tools', () => {
  return { previewBlur }
})

const UPLOAD_ID = '11111111-1111-4111-8111-111111111111'

function modelMissingError(): ApiError {
  return new ApiError({
    status: 409,
    message: 'The Depth model is not installed',
    body: {
      code: 'model_missing',
      models: [{ id: 'depth-anything-3-small', title: 'Depth Anything', bytes: 1024 }],
    },
  })
}

function renderPreview(attempt: number) {
  return renderHook(
    (props: { attempt: number }) => {
      return useBlurPreview({
        recordId: null,
        uploadId: UPLOAD_ID,
        versionId: null,
        strength: 40,
        focus: null,
        isOpen: true,
        attempt: props.attempt,
      })
    },
    { initialProps: { attempt } },
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  previewBlur.mockReset()
  clearBlurPreviewCache()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('blur upload preview failures', () => {
  it('sends an upload request and exposes the missing models', async () => {
    previewBlur.mockRejectedValueOnce(modelMissingError())

    const { result } = renderPreview(0)

    expect(previewBlur).toHaveBeenCalledTimes(1)

    expect(previewBlur.mock.calls[0]?.[0]).toEqual({
      uploadId: UPLOAD_ID,
      strength: 40,
      maxSide: 1024,
    })

    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(result.current.error).toBe('The Depth model is not installed')
    expect(result.current.missingModelIds).toEqual(['depth-anything-3-small'])
    expect(result.current.image).toBeNull()
  })

  it('retries the upload preview after an attempt bump', async () => {
    previewBlur.mockRejectedValueOnce(modelMissingError())
    previewBlur.mockResolvedValueOnce({ image: 'data:image/png;base64,upload' })

    const { rerender, result } = renderPreview(0)

    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(result.current.missingModelIds).toEqual(['depth-anything-3-small'])

    rerender({ attempt: 1 })

    await act(async () => {
      await vi.advanceTimersByTimeAsync(360)
      await Promise.resolve()
    })

    expect(previewBlur).toHaveBeenCalledTimes(2)
    expect(result.current.image).toBe('data:image/png;base64,upload')
    expect(result.current.missingModelIds).toEqual([])
    expect(result.current.error).toBeNull()
  })

  it('reads only a typed model_missing body', () => {
    expect(missingModelBodyOf(modelMissingError())?.models[0]?.id).toBe('depth-anything-3-small')
    expect(missingModelBodyOf(new ApiError({ status: 500, message: 'Nope' }))).toBeNull()
    expect(missingModelBodyOf(new Error('Nope'))).toBeNull()
  })
})
