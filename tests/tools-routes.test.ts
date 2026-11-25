import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { filter } from 'lodash-es'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import type * as ToolCancelRoute from '@/app/api/tools/[id]/cancel/route'
import type * as ToolIdRoute from '@/app/api/tools/[id]/route'
import type * as ToolAvailableRoute from '@/app/api/tools/available/route'
import type * as ToolsRoute from '@/app/api/tools/route'
import type * as ToolSegmentRoute from '@/app/api/tools/segment/route'
import { BUILTIN_MODELS } from '@/core/models/builtin-models'
import { type ToolRecord, ToolRecordSchema } from '@/core/schemas/tool-record'
import type * as ToolQueueModule from '@/server/jobs/tool-queue'
import type * as ToolsRepo from '@/server/repos/tools'
import type * as ToolSegmenterModule from '@/server/tools/segmenter'
import type { ToolSegmentParams } from '@/server/tools/segmenter'

const ROOT = path.join(os.tmpdir(), `tools-routes-${process.pid}-${Date.now()}`)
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
let segmenter: typeof ToolSegmenterModule
let listRoute: typeof ToolsRoute
let idRoute: typeof ToolIdRoute
let cancelRoute: typeof ToolCancelRoute
let availableRoute: typeof ToolAvailableRoute
let segmentRoute: typeof ToolSegmentRoute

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

function context(id: string) {
  return { params: Promise.resolve({ id }) }
}

function toolRecord(overrides: Partial<ToolRecord> = {}): ToolRecord {
  const now = new Date().toISOString()

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    role: 'upscale',
    engine: 'builtin',
    source: { uploadId: 'upload-1' },
    inputs: { scale: 2 },
    status: 'queued',
    cost: { currency: 'USD', estimatedUsd: 0, actualUsd: null, priceSource: 'unknown' },
    outputs: [],
    ...overrides,
  }
}

async function slowSegmenter(params: ToolSegmentParams) {
  const { signal } = params

  return new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => {
      reject(new Error('aborted'))
    })
  })
}

beforeAll(async () => {
  await fs.mkdir(path.join(ROOT, 'tools'), { recursive: true })

  repo = await import('@/server/repos/tools')
  queue = await import('@/server/jobs/tool-queue')
  segmenter = await import('@/server/tools/segmenter')
  listRoute = await import('@/app/api/tools/route')
  idRoute = await import('@/app/api/tools/[id]/route')
  cancelRoute = await import('@/app/api/tools/[id]/cancel/route')
  availableRoute = await import('@/app/api/tools/available/route')
  segmentRoute = await import('@/app/api/tools/segment/route')

  queue.configureToolQueue(async () => {
    return 'done'
  })
})

describe('tool routes', () => {
  it('creates a queued tool and lists it', async () => {
    const created = await listRoute.POST(
      request('POST', 'http://127.0.0.1:3000/api/tools', {
        role: 'upscale',
        engine: 'builtin',
        source: { uploadId: 'upload-1' },
        fromVersionId: null,
        inputs: { scale: 2 },
      }),
    )

    expect(created.status).toBe(201)

    const record = ToolRecordSchema.parse(await created.json())

    expect(record.status).toBe('queued')
    expect(record.role).toBe('upscale')

    const listed = await listRoute.GET(request('GET', 'http://127.0.0.1:3000/api/tools'))
    const items = z.array(ToolRecordSchema).parse(await listed.json())

    expect(
      items.some((item) => {
        return item.id === record.id
      }),
    ).toBe(true)
  })

  it('returns one record and a 404 for an unknown id', async () => {
    const record = toolRecord()

    await repo.saveTool(record)

    const found = await idRoute.GET(
      request('GET', `http://127.0.0.1:3000/api/tools/${record.id}`),
      context(record.id),
    )

    expect(found.status).toBe(200)
    expect(ToolRecordSchema.parse(await found.json()).id).toBe(record.id)

    const missing = await idRoute.GET(
      request('GET', `http://127.0.0.1:3000/api/tools/${randomUUID()}`),
      context(randomUUID()),
    )

    expect(missing.status).toBe(404)
  })
})

describe('tool lifecycle', () => {
  it('cancels a running record', async () => {
    const record = toolRecord({ status: 'running' })

    await repo.saveTool(record)

    const response = await cancelRoute.POST(
      request('POST', `http://127.0.0.1:3000/api/tools/${record.id}/cancel`),
      context(record.id),
    )

    expect(response.status).toBe(204)
    expect((await repo.getTool(record.id))?.status).toBe('cancelled')
  })

  it('cancels an active record before deleting it', async () => {
    const record = toolRecord({ status: 'running' })

    await repo.saveTool(record)

    const response = await idRoute.DELETE(
      request('DELETE', `http://127.0.0.1:3000/api/tools/${record.id}`),
      context(record.id),
    )

    expect(response.status).toBe(204)
    expect(await repo.getTool(record.id)).toBeNull()
  })

  it('lists available tools for a role and kind', async () => {
    const response = await availableRoute.GET(
      request('GET', 'http://127.0.0.1:3000/api/tools/available?role=upscale&kind=image'),
    )

    expect(response.status).toBe(200)

    const body = await response.json()

    expect(body).toHaveLength(filter(BUILTIN_MODELS, { role: 'upscale' }).length)

    expect(body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          role: 'upscale',
          engine: 'builtin',
          kind: 'image',
          modelId: 'realesr-anime6b',
        }),
        expect.objectContaining({
          role: 'upscale',
          engine: 'builtin',
          kind: 'image',
          modelId: 'realesr-x4v3',
        }),
      ]),
    )
  })
})

describe('tool segment route', () => {
  it('reports a missing segmenter and caps a slow one', async () => {
    segmenter.registerToolSegmenter(null)

    const missing = await segmentRoute.POST(
      request('POST', 'http://127.0.0.1:3000/api/tools/segment', {
        source: { uploadId: 'upload-1' },
        inputs: { points: [{ x: 1, y: 2, label: 1 }] },
      }),
    )

    expect(missing.status).toBe(501)

    segmenter.registerToolSegmenter(slowSegmenter)

    const slow = await segmentRoute.POST(
      request('POST', 'http://127.0.0.1:3000/api/tools/segment', {
        source: { uploadId: 'upload-1' },
        inputs: { points: [{ x: 1, y: 2, label: 1 }] },
      }),
    )

    expect(slow.status).toBe(504)

    segmenter.registerToolSegmenter(null)
  }, 10_000)
})

describe('tool client', () => {
  it('builds the list, get, create, cancel, remove, available and segment calls', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = []

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init })

        if (init?.method === 'DELETE' || init?.method === 'POST') {
          if (url.endsWith('/cancel')) {
            return new Response(null, { status: 204 })
          }

          return new Response(JSON.stringify({}))
        }

        return new Response(JSON.stringify([]))
      }),
    )

    const client = await import('@/lib/api/tools')
    const id = randomUUID()

    await client.listTools()
    await client.getTool(id)

    await client.createTool({
      role: 'upscale',
      engine: 'builtin',
      source: { uploadId: 'upload-1' },
      fromVersionId: null,
      inputs: { scale: 2 },
    })

    await client.cancelTool(id)
    await client.removeTool(id)
    await client.availableTools({ role: 'upscale', kind: 'image' })

    await client.segmentTool({
      source: { uploadId: 'upload-1' },
      inputs: { points: [{ x: 1, y: 2, label: 1 }] },
    })

    expect(
      calls.map((call) => {
        return call.url
      }),
    ).toEqual([
      '/api/tools',
      `/api/tools/${id}`,
      '/api/tools',
      `/api/tools/${id}/cancel`,
      `/api/tools/${id}`,
      '/api/tools/available?role=upscale&kind=image',
      '/api/tools/segment',
    ])

    expect(calls[2]?.init?.method).toBe('POST')
    expect(calls[4]?.init?.method).toBe('DELETE')

    vi.unstubAllGlobals()
  })
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  await fs.rm(ROOT, { recursive: true, force: true })
})
