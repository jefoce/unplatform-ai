import { randomBytes, randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import * as ApplyRoute from '@/app/api/tools/clean-up/apply/route'
import * as CancelRoute from '@/app/api/tools/clean-up/cancel/route'
import * as PreviewRoute from '@/app/api/tools/clean-up/preview/route'
import { MAX_JSON_BODY_BYTES } from '@/core/constants'
import { ModelMissingError } from '@/core/tools/tool-errors'
import { writeMaskPng } from '@/server/masks/files'
import * as Temp from '@/server/tools/clean-up/temp'
import type * as SourceModule from '@/server/tools/source'

const mocks = vi.hoisted(() => {
  return {
    resolveSource: vi.fn(),
    builtinResult: vi.fn(),
    appendCleanUpVersion: vi.fn(),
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
    appendCleanUpVersion: mocks.appendCleanUpVersion,
  }
})

vi.mock('@/server/jobs/tool-local-task', () => {
  return {
    runLocalToolTask: (task: () => Promise<unknown>) => {
      return task()
    },
    runLocalToolPreview: (params: { task: () => Promise<unknown> }) => {
      return params.task()
    },
  }
})

const SOURCE_META = {
  recordId: 'record-1',
  parentVersionId: null,
  sourceRef: 'images/source.png',
  sourceWidth: 4,
  sourceHeight: 4,
  sourceHasAlpha: false,
}

const SOURCE = {
  recordId: 'record-1',
  file: '/tmp/source.png',
  ref: 'images/source.png',
  width: 4,
  height: 4,
  hasAlpha: false,
  parentVersionId: null,
}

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

async function makeSession(): Promise<{ sessionId: string; token: string }> {
  const sessionId = randomUUID()

  await Temp.writeCleanUpSession(sessionId, { ...SOURCE_META, results: [] })

  const stored = await Temp.storeCleanUpResult({
    sessionId,
    data: png,
    ext: 'png',
    width: 4,
    height: 4,
    hasAlpha: false,
  })

  return { sessionId, token: stored.token }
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

afterAll(async () => {
  await Temp.sweepCleanUpTemps()
})

beforeEach(() => {
  mocks.resolveSource.mockReset()
  mocks.builtinResult.mockReset()
  mocks.appendCleanUpVersion.mockReset()
})

describe('clean up preview route', () => {
  it('serves the working file with its image content type', async () => {
    const { token } = await makeSession()

    const response = await PreviewRoute.GET(
      request(
        'GET',
        `http://127.0.0.1:3000/api/tools/clean-up/preview?token=${encodeURIComponent(token)}`,
      ),
    )

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
  })

  it('returns 404 for an unknown token', async () => {
    const response = await PreviewRoute.GET(
      request('GET', 'http://127.0.0.1:3000/api/tools/clean-up/preview?token=missing'),
    )

    expect(response.status).toBe(404)
  })

  it('returns the typed 409 when the model is not installed', async () => {
    mocks.resolveSource.mockResolvedValue(SOURCE)
    mocks.builtinResult.mockRejectedValueOnce(new ModelMissingError(['migan-512']))
    const maskId = await writeMaskPng(maskDataUrl)

    const response = await PreviewRoute.POST(
      request('POST', 'http://127.0.0.1:3000/api/tools/clean-up/preview', {
        source: { recordKind: 'image', recordId: 'record-1' },
        maskId,
        engine: 'fast',
      }),
    )

    const body = z.object({ code: z.string() }).parse(await response.json())

    expect(response.status).toBe(409)
    expect(body.code).toBe('model_missing')
    expect(mocks.builtinResult.mock.calls[0]?.[0].signal).toBeInstanceOf(AbortSignal)
  })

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
    const requestBody = {
      source: { recordKind: 'image', recordId: 'record-1' },
      maskId,
      engine: 'fast',
    }
    const json = JSON.stringify(requestBody)

    expect(largeMaskDataUrl.length).toBeGreaterThan(MAX_JSON_BODY_BYTES)
    expect(json.length).toBeLessThan(MAX_JSON_BODY_BYTES)
    expect(json).not.toContain('data:image')

    const response = await PreviewRoute.POST(
      request('POST', 'http://127.0.0.1:3000/api/tools/clean-up/preview', requestBody),
    )

    const mask = mocks.builtinResult.mock.calls[0]?.[0].mask as Uint8Array

    expect(response.status).toBe(200)
    expect(mask).toBeInstanceOf(Uint8Array)
    expect(mask.byteLength).toBe(16)
  })

  it('rejects a source above the measured Clean up limit', async () => {
    mocks.resolveSource.mockResolvedValue({ ...SOURCE, width: 10304, height: 5760 })

    const response = await PreviewRoute.POST(
      request('POST', 'http://127.0.0.1:3000/api/tools/clean-up/preview', {
        source: { recordKind: 'image', recordId: 'record-1' },
        maskId: randomUUID(),
        engine: 'fast',
      }),
    )
    const body = z.object({ error: z.string() }).parse(await response.json())

    expect(response.status).toBe(409)
    expect(body.error).toBe('Clean up works up to 5152×2880. Use a smaller version.')
    expect(mocks.builtinResult).not.toHaveBeenCalled()
  })

  it('sweeps the session on apply', async () => {
    const { sessionId, token } = await makeSession()
    const dir = path.join(Temp.CLEAN_UP_TMP_DIR, sessionId)

    mocks.appendCleanUpVersion.mockResolvedValueOnce({ versionId: randomUUID() })

    const response = await ApplyRoute.POST(
      request('POST', 'http://127.0.0.1:3000/api/tools/clean-up/apply', {
        workingToken: token,
      }),
    )

    expect(response.status).toBe(200)
    await expect(fs.access(dir)).rejects.toThrow()
  })

  it('sweeps the session on cancel', async () => {
    const { sessionId, token } = await makeSession()
    const dir = path.join(Temp.CLEAN_UP_TMP_DIR, sessionId)

    const response = await CancelRoute.POST(
      request('POST', 'http://127.0.0.1:3000/api/tools/clean-up/cancel', {
        workingToken: token,
      }),
    )

    expect(response.status).toBe(204)
    await expect(fs.access(dir)).rejects.toThrow()
  })

  it('returns 204 when the engine reports a cancelled run', async () => {
    mocks.resolveSource.mockResolvedValue(SOURCE)
    mocks.builtinResult.mockRejectedValueOnce(
      new DOMException('The clean-up run was cancelled', 'AbortError'),
    )
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    const maskId = await writeMaskPng(maskDataUrl)

    const response = await PreviewRoute.POST(
      request('POST', 'http://127.0.0.1:3000/api/tools/clean-up/preview', {
        source: { recordKind: 'image', recordId: 'record-1' },
        maskId,
        engine: 'fast',
      }),
    )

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
    const body = JSON.stringify({
      source: { recordKind: 'image', recordId: 'record-1' },
      maskId,
      engine: 'fast',
    })
    const aborted = new Request('http://127.0.0.1:3000/api/tools/clean-up/preview', {
      method: 'POST',
      headers: {
        host: '127.0.0.1:3000',
        'sec-fetch-site': 'same-origin',
        'content-type': 'application/json',
      },
      body,
      signal: controller.signal,
    })

    controller.abort()

    const response = await PreviewRoute.POST(aborted)

    expect(response.status).toBe(204)
    expect(logged).not.toHaveBeenCalled()
    logged.mockRestore()
  })
})
