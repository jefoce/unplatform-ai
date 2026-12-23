import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type * as ToolCancelRoute from '@/app/api/tools/[id]/cancel/route'
import type * as ConstantsModule from '@/core/constants'
import type { ToolRecord } from '@/core/schemas/tool-record'
import type * as ToolQueueModule from '@/server/jobs/tool-queue'
import type * as ToolsRepo from '@/server/repos/tools'

const ROOT = path.join(os.tmpdir(), `tool-cancel-route-${process.pid}-${Date.now()}`)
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
let cancelRoute: typeof ToolCancelRoute

function request(method: string, url: string): Request {
  return new Request(url, {
    method,
    headers: { host: '127.0.0.1:3000', 'sec-fetch-site': 'same-origin' },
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
  cancelRoute = await import('@/app/api/tools/[id]/cancel/route')

  queue.configureToolQueue(async () => {
    return 'done'
  })
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('tool cancel route outcomes', () => {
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
})
