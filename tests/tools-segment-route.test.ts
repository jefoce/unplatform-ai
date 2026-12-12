import { beforeAll, describe, expect, it, vi } from 'vitest'

import type * as ToolSegmentRoute from '@/app/api/tools/segment/route'
import { ModelMissingError } from '@/core/tools/tool-errors'
import type * as ToolSegmenterModule from '@/server/tools/segmenter'
import type { ToolSegmentParams } from '@/server/tools/segmenter'

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

let segmenter: typeof ToolSegmenterModule
let segmentRoute: typeof ToolSegmentRoute

function request(body: unknown): Request {
  return new Request('http://127.0.0.1:3000/api/tools/segment', {
    method: 'POST',
    headers: {
      host: '127.0.0.1:3000',
      'sec-fetch-site': 'same-origin',
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  })
}

async function slowSegmenter(params: ToolSegmentParams) {
  const { signal } = params

  return new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => {
      reject(new Error('aborted'))
    })
  })
}

const SEGMENT_BODY = {
  source: { uploadId: 'upload-1' },
  inputs: { points: [{ x: 1, y: 2, label: 1 }] },
}

beforeAll(async () => {
  segmenter = await import('@/server/tools/segmenter')
  segmentRoute = await import('@/app/api/tools/segment/route')
})

describe('tool segment route', () => {
  it('reports a missing segmenter and caps a slow one', async () => {
    segmenter.registerToolSegmenter(null)

    const missing = await segmentRoute.POST(request(SEGMENT_BODY))

    expect(missing.status).toBe(501)

    segmenter.registerToolSegmenter(slowSegmenter)

    const slow = await segmentRoute.POST(request(SEGMENT_BODY))

    expect(slow.status).toBe(504)

    segmenter.registerToolSegmenter(null)
  }, 10_000)

  it('returns the typed model missing body as a 409', async () => {
    segmenter.registerToolSegmenter(async () => {
      throw new ModelMissingError(['sam2-tiny'])
    })

    const response = await segmentRoute.POST(request(SEGMENT_BODY))

    expect(response.status).toBe(409)

    const body = await response.json()

    expect(body.code).toBe('model_missing')
    expect(body.models).toEqual([expect.objectContaining({ id: 'sam2-tiny' })])

    segmenter.registerToolSegmenter(null)
  })
})
