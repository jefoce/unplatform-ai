import { afterEach, describe, expect, it, vi } from 'vitest'

import { startModelDownload } from '@/lib/api/models'
import { modelCancelPath, modelDownloadPath, modelPath } from '@/lib/api/swr-keys'
import { ApiError } from '@/lib/fetcher'
import * as urls from '@/server/models/urls'

const MODEL_ID = 'realesr-x4v3'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('model route paths', () => {
  it('targets the per-model routes without the builtin list prefix', () => {
    expect(modelPath(MODEL_ID)).toBe(`/api/models/${MODEL_ID}`)
    expect(modelDownloadPath(MODEL_ID)).toBe(`/api/models/${MODEL_ID}/download`)
    expect(modelCancelPath(MODEL_ID)).toBe(`/api/models/${MODEL_ID}/cancel`)
  })
})

describe('model route errors', () => {
  it('turns an HTML 404 on the download route into a restart hint', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response('<!DOCTYPE html><title>Not Found</title>', {
          status: 404,
          statusText: 'Not Found',
          headers: { 'content-type': 'text/html; charset=utf-8' },
        })
      }),
    )

    const error: unknown = await startModelDownload(MODEL_ID).catch((caught: unknown) => {
      return caught
    })

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).status).toBe(404)

    expect((error as ApiError).message).toBe(
      `Download service unavailable. Restart the app. (/api/models/${MODEL_ID}/download)`,
    )

    expect((error as ApiError).message).not.toContain('Not Found')
  })

  it('keeps a JSON 404 message from the route', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return Response.json({ error: 'Model not found' }, { status: 404 })
      }),
    )

    const error: unknown = await startModelDownload(MODEL_ID).catch((caught: unknown) => {
      return caught
    })

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).message).toBe('Model not found')
  })
})

describe('model URL guard', () => {
  it('accepts HTTPS on an allowed download host and rejects other origins', () => {
    expect(() => {
      urls.assertModelUrl('http://github.com/org/repo/releases/download/v1/model.tar.zst')
    }).toThrow('Model URL must use HTTPS on an allowed download host')

    expect(() => {
      urls.assertModelUrl('https://huggingface.co/model.onnx')
    }).toThrow('Model URL must use HTTPS on an allowed download host')

    expect(() => {
      urls.assertModelUrl('https://github.com/org/repo/releases/download/v1/model.tar.zst')
    }).not.toThrow()

    expect(() => {
      urls.assertModelUrl('https://objects.githubusercontent.com/file')
    }).not.toThrow()

    expect(() => {
      urls.assertModelUrl('https://example.com/model.onnx')
    }).toThrow('Model URL must use HTTPS on an allowed download host')
  })

  it('allows GitHub release and object redirect hosts only', () => {
    expect(() => {
      urls.assertModelRedirectUrl('https://us.aws.cdn.hf.co/file')
    }).toThrow('Model redirect left an allowed download host')

    expect(() => {
      urls.assertModelRedirectUrl('https://github.com/org/repo/releases/download/v1/model.tar.zst')
    }).not.toThrow()

    expect(() => {
      urls.assertModelRedirectUrl('https://objects.githubusercontent.com/file')
    }).not.toThrow()

    expect(() => {
      urls.assertModelRedirectUrl('https://evil.example/file')
    }).toThrow('Model redirect left an allowed download host')
  })
})
