import { describe, expect, it, vi } from 'vitest'

import { POST } from '@/app/api/tools/segment/route'
import type { ToolSegmentBody } from '@/core/api/tools'
import { registerToolSegmenter, type ToolSegmentParams } from '@/server/tools/segmenter'

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

const RECORD_ID = '11111111-1111-4111-8111-111111111111'
const OUTPUT_ID = '22222222-2222-4222-8222-222222222222'

const BODY = {
  source: { recordKind: 'image', recordId: RECORD_ID, outputId: OUTPUT_ID },
  inputs: { points: [], box: { x1: 512, y1: 96, x2: 940, y2: 560 } },
} satisfies ToolSegmentBody

function segmentRequest(body: ToolSegmentBody): Request {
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

describe('segment request body', () => {
  it('accepts the box-only prompt the mask editor sends', async () => {
    const calls: ToolSegmentParams[] = []

    registerToolSegmenter(async (params) => {
      calls.push(params)

      return { mask: 'data:image/png;base64,AAAA', score: 0.75 }
    })

    try {
      const response = await POST(segmentRequest(BODY))

      expect(response.status).toBe(200)
      expect(calls).toHaveLength(1)
      expect(calls[0]?.inputs).toEqual(BODY.inputs)
    } finally {
      registerToolSegmenter(null)
    }
  })
})
