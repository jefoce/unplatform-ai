import { randomBytes, randomUUID } from 'node:crypto'

import sharp from 'sharp'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import * as PreviewRoute from '@/app/api/tools/clean-up/preview/route'
import { MAX_JSON_BODY_BYTES } from '@/core/constants'
import { writeMaskPng } from '@/server/masks/files'
import type * as SourceModule from '@/server/tools/source'

const mocks = vi.hoisted(() => {
  return {
    resolveSource: vi.fn(),
    builtinResult: vi.fn(),
  }
})

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

vi.mock('@/server/tools/source', async (importOriginal) => {
  const actual = await importOriginal<typeof SourceModule>()

  return { ...actual, resolveSource: mocks.resolveSource }
})

vi.mock('@/server/tools/clean-up/run', () => {
  return {
    builtinResult: mocks.builtinResult,
    appendCleanUpVersion: vi.fn(),
  }
})

vi.mock('@/server/tools/tool-local-task', () => {
  return {
    runLocalToolTask: (task: () => Promise<unknown>) => {
      return task()
    },
    runLocalToolPreview: (params: { task: () => Promise<unknown> }) => {
      return params.task()
    },
  }
})

const SOURCE = {
  recordId: 'record-1',
  file: '/tmp/source.png',
  ref: 'images/source.png',
  width: 4,
  height: 4,
  hasAlpha: false,
  parentVersionId: null,
}

const PREVIEW_URL = 'http://127.0.0.1:3000/api/tools/clean-up/preview'

let png: Buffer
let largeMaskDataUrl: string
let maskDataUrl: string

function request(method: string, url: string, body?: unknown): Request {
  return new Request(url, {
    method,
    headers: {
      host: '127.0.0.1:3000',
      'sec-fetch-site': 'same-origin',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

function previewBody(maskId: string): Record<string, unknown> {
  return {
    source: { recordKind: 'image', recordId: 'record-1' },
    maskId,
    engine: 'fast',
  }
}

beforeAll(async () => {
  png = await sharp({
    create: { width: 4, height: 4, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .png()
    .toBuffer()

  maskDataUrl = `data:image/png;base64,${png.toString('base64')}`

  const noise = await sharp(randomBytes(1024 * 1024 * 4), {
    raw: { width: 1024, height: 1024, channels: 4 },
  })
    .png()
    .toBuffer()

  largeMaskDataUrl = `data:image/png;base64,${noise.toString('base64')}`
})

describe('clean up preview cancellation', () => {
  it('returns 204 when the engine reports a cancelled run', async () => {
    mocks.resolveSource.mockResolvedValue(SOURCE)

    mocks.builtinResult.mockRejectedValueOnce(
      new DOMException('The clean-up run was cancelled', 'AbortError'),
    )

    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const maskId = await writeMaskPng(maskDataUrl)

    const response = await PreviewRoute.POST(request('POST', PREVIEW_URL, previewBody(maskId)))

    expect(response.status).toBe(204)
    expect(logged).not.toHaveBeenCalled()
    logged.mockRestore()
  })

  it('returns 204 when the client aborts the request', async () => {
    mocks.resolveSource.mockResolvedValue(SOURCE)
    mocks.builtinResult.mockRejectedValueOnce(new Error('The clean-up run was cancelled'))
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const controller = new AbortController()
    const maskId = await writeMaskPng(maskDataUrl)

    const aborted = new Request(PREVIEW_URL, {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3000',
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json',
      },
      body: JSON.stringify(previewBody(maskId)),
      signal: controller.signal,
    })

    controller.abort()

    const response = await PreviewRoute.POST(aborted)

    expect(response.status).toBe(204)
    expect(logged).not.toHaveBeenCalled()
    logged.mockRestore()
  })
})

describe('clean up preview body and limit', () => {
  it('sends only the mask id and reads the mask file on the server', async () => {
    mocks.resolveSource.mockResolvedValue(SOURCE)

    mocks.builtinResult.mockResolvedValueOnce({
      data: png,
      ext: 'png',
      width: 4,
      height: 4,
      hasAlpha: false,
    })

    const maskId = await writeMaskPng(largeMaskDataUrl)
    const body = previewBody(maskId)
    const json = JSON.stringify(body)

    expect(largeMaskDataUrl.length).toBeGreaterThan(MAX_JSON_BODY_BYTES)
    expect(json.length).toBeLessThan(MAX_JSON_BODY_BYTES)
    expect(json).not.toContain('data:image')

    const response = await PreviewRoute.POST(request('POST', PREVIEW_URL, body))
    const mask = mocks.builtinResult.mock.calls[0]?.[0].mask as Uint8Array

    expect(response.status).toBe(200)
    expect(mask).toBeInstanceOf(Uint8Array)
    expect(mask.byteLength).toBe(16)
  })

  it('rejects a source above the measured Clean up limit', async () => {
    mocks.resolveSource.mockResolvedValue({ ...SOURCE, width: 10304, height: 5760 })

    const response = await PreviewRoute.POST(
      request('POST', PREVIEW_URL, previewBody(randomUUID())),
    )

    const body = z.object({ error: z.string() }).parse(await response.json())

    expect(response.status).toBe(409)
    expect(body.error).toBe('Clean up works up to 5152×2880. Use a smaller version.')
    expect(mocks.builtinResult).not.toHaveBeenCalled()
  })
})
