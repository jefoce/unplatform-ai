import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type * as ToolsRoute from '@/app/api/tools/route'
import type * as ToolQueueModule from '@/server/jobs/tool-queue'
import type * as ToolsRepo from '@/server/repos/tools'

const ROOT = path.join(os.tmpdir(), `tools-route-idem-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

let repo: typeof ToolsRepo
let queue: typeof ToolQueueModule
let listRoute: typeof ToolsRoute

const BODY = {
  role: 'upscale',
  engine: 'builtin',
  source: { uploadId: 'upload-1' },
  fromVersionId: null,
  inputs: { scale: 2 },
} as const

function request(key?: string): Request {
  const headers: Record<string, string> = {
    host: '127.0.0.1:3000',
    'sec-fetch-site': 'same-origin',
    'content-type': 'application/json',
  }

  if (key !== undefined) {
    headers['Idempotency-Key'] = key
  }

  return new Request('http://127.0.0.1:3000/api/tools', {
    method: 'POST',
    headers,
    body: JSON.stringify(BODY),
  })
}

beforeAll(async () => {
  await fs.mkdir(path.join(ROOT, 'tools'), { recursive: true })

  repo = await import('@/server/repos/tools')
  queue = await import('@/server/jobs/tool-queue')
  listRoute = await import('@/app/api/tools/route')

  queue.configureToolQueue(async () => {
    return 'done'
  })
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('POST /api/tools idempotency', () => {
  it('returns the same run for a repeated Idempotency-Key', async () => {
    const key = 'tool-double-click-1'
    const first = await listRoute.POST(request(key))
    const firstBody = (await first.json()) as { id: string }

    expect(first.status).toBe(201)

    const second = await listRoute.POST(request(key))
    const secondBody = (await second.json()) as { id: string }

    expect(second.status).toBe(201)
    expect(secondBody.id).toBe(firstBody.id)

    const records = await repo.listTools()

    const matching = records.filter((record) => {
      return record.role === 'upscale'
    })

    expect(matching).toHaveLength(1)
  })

  it('creates a second record under a different key', async () => {
    const first = await listRoute.POST(request('tool-double-click-2'))
    const firstBody = (await first.json()) as { id: string }
    const second = await listRoute.POST(request('tool-double-click-3'))
    const secondBody = (await second.json()) as { id: string }

    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(secondBody.id).not.toBe(firstBody.id)
  })

  it('still creates without a key', async () => {
    const first = await listRoute.POST(request())
    const second = await listRoute.POST(request())

    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
  })

  it('treats a blank key as missing', async () => {
    const first = await listRoute.POST(request(''))
    const firstBody = (await first.json()) as { id: string }
    const second = await listRoute.POST(request(''))
    const secondBody = (await second.json()) as { id: string }

    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(secondBody.id).not.toBe(firstBody.id)
  })
})
