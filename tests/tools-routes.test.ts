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
import type * as ConstantsModule from '@/core/constants'
import { BUILTIN_MODELS } from '@/core/models/builtin-models'
import { type ToolRecord, ToolRecordSchema } from '@/core/schemas/tool-record'
import type * as ToolQueueModule from '@/server/jobs/tool-queue'
import type * as ToolsRepo from '@/server/repos/tools'

const ROOT = path.join(os.tmpdir(), `tools-routes-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

vi.mock('@/core/constants', async (importOriginal) => {
  const actual = await importOriginal<typeof ConstantsModule>()

  return { ...actual, TOOL_CANCEL_WAIT_MS: 50 }
})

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
let idRoute: typeof ToolIdRoute
let cancelRoute: typeof ToolCancelRoute
let availableRoute: typeof ToolAvailableRoute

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

beforeAll(async () => {
  await fs.mkdir(path.join(ROOT, 'tools'), { recursive: true })

  repo = await import('@/server/repos/tools')
  queue = await import('@/server/jobs/tool-queue')
  listRoute = await import('@/app/api/tools/route')
  idRoute = await import('@/app/api/tools/[id]/route')
  cancelRoute = await import('@/app/api/tools/[id]/cancel/route')
  availableRoute = await import('@/app/api/tools/available/route')

  queue.configureToolQueue(async () => {
    return 'done'
  })
})

describe('tool create validation', () => {
  it('rejects inputs that do not match the requested role', async () => {
    const response = await listRoute.POST(
      request('POST', 'http://127.0.0.1:3000/api/tools', {
        role: 'inpaint',
        engine: 'builtin',
        source: { uploadId: 'upload-1' },
        fromVersionId: null,
        inputs: { scale: 2 },
      }),
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ error: 'Invalid request' })
  })

  it('rejects a custom tool without a binding', async () => {
    const response = await listRoute.POST(
      request('POST', 'http://127.0.0.1:3000/api/tools', {
        role: 'upscale',
        engine: 'custom',
        source: { uploadId: 'upload-1' },
        fromVersionId: null,
        inputs: { scale: 2 },
      }),
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'A custom tool needs a binding' })
  })

  it('rejects an inpaint run without masks', async () => {
    const response = await listRoute.POST(
      request('POST', 'http://127.0.0.1:3000/api/tools', {
        role: 'inpaint',
        engine: 'builtin',
        source: { uploadId: 'upload-1' },
        fromVersionId: null,
        inputs: { prompt: 'remove it' },
      }),
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'A mask is required for this tool' })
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
    expect(record.destination).toBe('version')

    expect(record.cost).toEqual({
      currency: 'USD',
      estimatedUsd: 0,
      actualUsd: 0,
      priceSource: 'local',
    })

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

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ outcome: 'cancelled' })
    expect((await repo.getTool(record.id))?.status).toBe('cancelled')
  })

  it('reports a not_active cancel outcome', async () => {
    const record = toolRecord({ status: 'completed' })

    await repo.saveTool(record)

    const response = await cancelRoute.POST(
      request('POST', `http://127.0.0.1:3000/api/tools/${record.id}/cancel`),
      context(record.id),
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ outcome: 'not_active' })
  })

  it('reports a not_found cancel outcome', async () => {
    const id = randomUUID()
    const response = await cancelRoute.POST(
      request('POST', `http://127.0.0.1:3000/api/tools/${id}/cancel`),
      context(id),
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ outcome: 'not_found' })
  })

  it('reports an unconfirmed cancel outcome', async () => {
    const record = toolRecord({ status: 'running' })
    const started = Promise.withResolvers<void>()

    await repo.saveTool(record)

    queue.configureToolQueue(async () => {
      started.resolve()
      await new Promise(() => {})

      return 'done'
    })

    void queue.startTool(record.id)
    await started.promise

    const response = await cancelRoute.POST(
      request('POST', `http://127.0.0.1:3000/api/tools/${record.id}/cancel`),
      context(record.id),
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ outcome: 'unconfirmed' })
    expect((await repo.getTool(record.id))?.status).toBe('cancel_unconfirmed')

    queue.configureToolQueue(async () => {
      return 'done'
    })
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

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  await fs.rm(ROOT, { recursive: true, force: true })
})
