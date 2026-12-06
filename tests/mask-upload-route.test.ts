import sharp from 'sharp'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import * as UploadRoute from '@/app/api/masks/upload/route'
import { MAX_UPLOAD_BYTES } from '@/core/constants'
import { readMaskPng, removeMaskPng } from '@/server/masks/files'

import { streamOver, type StreamRequestInit } from './helpers/oversized-stream'

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

let png: Buffer

beforeAll(async () => {
  png = await sharp({
    create: { width: 8, height: 8, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } },
  })
    .png()
    .toBuffer()
})

function request(body?: BodyInit, headers: Record<string, string> = {}): Request {
  return new Request('http://127.0.0.1:3000/api/masks/upload', {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3000',
      'sec-fetch-site': 'same-origin',
      ...headers,
    },
    body,
  })
}

function streamRequest(capBytes: number): Request {
  const init: StreamRequestInit = {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3000',
      'sec-fetch-site': 'same-origin',
      'content-type': 'image/png',
    },
    body: streamOver(capBytes),
    duplex: 'half',
  }

  return new Request('http://127.0.0.1:3000/api/masks/upload', init)
}

describe('mask upload route', () => {
  it('stores a raw PNG and returns its id', async () => {
    const response = await UploadRoute.POST(
      request(new Uint8Array(png), { 'content-type': 'image/png' }),
    )

    const body = (await response.json()) as { id: string }
    const stored = await readMaskPng(body.id)

    expect(response.status).toBe(200)
    expect(stored?.equals(png)).toBe(true)

    await removeMaskPng(body.id)
  })

  it('rejects a JSON body', async () => {
    const response = await UploadRoute.POST(request('{}', { 'content-type': 'application/json' }))

    expect(response.status).toBe(415)
  })

  it('rejects a declared body over the upload cap', async () => {
    const response = await UploadRoute.POST(
      request(new Uint8Array(png), {
        'content-type': 'image/png',
        'content-length': String(MAX_UPLOAD_BYTES + 1),
      }),
    )

    expect(response.status).toBe(413)
  })

  it('rejects a streamed body over the upload cap with no content-length', async () => {
    const body = streamRequest(MAX_UPLOAD_BYTES)

    expect(body.headers.get('content-length')).toBeNull()

    const response = await UploadRoute.POST(body)

    expect(response.status).toBe(413)
  })
})
