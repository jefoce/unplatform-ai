import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type * as GenerationsRoute from '@/app/api/generations/route'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type * as GenerationsRepo from '@/server/repos/generations'

import { MAX_IDS } from '../src/core/constants'
import { record } from './helpers/history-records'

const ROOT = path.join(os.tmpdir(), `cf-generations-routes-${process.pid}-${Date.now()}`)
const VIDEOS = path.join(ROOT, 'videos')
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

let repo: typeof GenerationsRepo
let route: typeof GenerationsRoute
let testIndex = 0

beforeAll(async () => {
  await fs.mkdir(VIDEOS, { recursive: true })
  repo = await import('@/server/repos/generations')
  route = await import('@/app/api/generations/route')
})

beforeEach(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
  await fs.mkdir(VIDEOS, { recursive: true })

  testIndex += 1
  const stamp = new Date(Date.now() + testIndex * 1000)

  await fs.utimes(VIDEOS, stamp, stamp)
  await repo.listGenerations()
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })

  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT

    return
  }

  process.env.STORAGE_ROOT = PREVIOUS_ROOT
})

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

interface ListBody {
  items: GenerationRecord[]
  nextCursor: string | null
  activeCount: number
  isStale: boolean
}

async function save(
  id: string,
  overrides: Omit<Parameters<typeof record>[0], 'id'>,
): Promise<GenerationRecord> {
  const saved = record({ id, ...overrides })

  await repo.saveGeneration(saved)

  return saved
}

describe('GET /api/generations filters', () => {
  it('filters history and keeps the global active count', async () => {
    const liked = await save(randomUUID(), {
      createdAt: '2026-01-01T00:00:00.000Z',
      favorite: true,
      prompt: 'Red fox',
    })

    const active = await save(randomUUID(), {
      createdAt: '2026-01-02T00:00:00.000Z',
      status: 'in_progress',
      prompt: 'Blue whale',
    })

    const done = await save(randomUUID(), {
      createdAt: '2026-01-03T00:00:00.000Z',
      prompt: 'Red panda',
    })

    const filtered = await route.GET(
      request('GET', 'http://127.0.0.1:3000/api/generations?q=red&favorite=1'),
    )

    const filteredBody = (await filtered.json()) as ListBody

    expect(filtered.status).toBe(200)

    expect(
      filteredBody.items.map((item) => {
        return item.id
      }),
    ).toEqual([liked.id])

    expect(filteredBody.nextCursor).toBeNull()
    expect(filteredBody.activeCount).toBe(1)
    expect(filteredBody.isStale).toBe(false)

    const activeOnly = await route.GET(
      request('GET', 'http://127.0.0.1:3000/api/generations?status=active'),
    )

    const activeBody = (await activeOnly.json()) as ListBody

    expect(
      activeBody.items.map((item) => {
        return item.id
      }),
    ).toEqual([active.id])

    const byQuery = await route.GET(request('GET', 'http://127.0.0.1:3000/api/generations?q=red'))
    const byQueryBody = (await byQuery.json()) as ListBody

    expect(
      byQueryBody.items.map((item) => {
        return item.id
      }),
    ).toEqual([done.id, liked.id])
  })
})

describe('GET /api/generations pages', () => {
  it('walks sorted history pages with a cursor', async () => {
    const liked = await save(randomUUID(), {
      createdAt: '2026-01-01T00:00:00.000Z',
      favorite: true,
    })

    const active = await save(randomUUID(), {
      createdAt: '2026-01-02T00:00:00.000Z',
      status: 'in_progress',
    })

    const done = await save(randomUUID(), { createdAt: '2026-01-03T00:00:00.000Z' })

    const first = await route.GET(request('GET', 'http://127.0.0.1:3000/api/generations?limit=1'))
    const firstBody = (await first.json()) as ListBody

    expect(
      firstBody.items.map((item) => {
        return item.id
      }),
    ).toEqual([done.id])

    expect(firstBody.nextCursor).not.toBeNull()

    const next = await route.GET(
      request(
        'GET',
        `http://127.0.0.1:3000/api/generations?limit=1&cursor=${encodeURIComponent(firstBody.nextCursor ?? '')}`,
      ),
    )

    const nextBody = (await next.json()) as ListBody

    expect(
      nextBody.items.map((item) => {
        return item.id
      }),
    ).toEqual([active.id])

    expect(nextBody.items[0]?.id).not.toBe(liked.id)
  })
})

describe('GET /api/generations ids', () => {
  it('looks records up by id and sorts the result', async () => {
    const older = await save(randomUUID(), { createdAt: '2026-01-01T00:00:00.000Z' })

    const newer = await save(randomUUID(), {
      createdAt: '2026-01-02T00:00:00.000Z',
      status: 'completed',
    })

    await save(randomUUID(), { createdAt: '2026-01-03T00:00:00.000Z' })

    const response = await route.GET(
      request('GET', `http://127.0.0.1:3000/api/generations?ids=${older.id},${newer.id}`),
    )

    const body = (await response.json()) as ListBody

    expect(response.status).toBe(200)

    expect(
      body.items.map((item) => {
        return item.id
      }),
    ).toEqual([newer.id, older.id])

    expect(body.nextCursor).toBeNull()
    expect(body.activeCount).toBe(0)
  })
})

describe('GET /api/generations validation', () => {
  it('rejects too many ids and an invalid query value', async () => {
    const ids = Array.from({ length: MAX_IDS + 1 }, () => {
      return randomUUID()
    }).join(',')

    const tooMany = await route.GET(
      request('GET', `http://127.0.0.1:3000/api/generations?ids=${ids}`),
    )

    expect(tooMany.status).toBe(400)
    expect(await tooMany.json()).toEqual({ error: `Too many ids (max ${MAX_IDS})` })

    const invalid = await route.GET(
      request('GET', 'http://127.0.0.1:3000/api/generations?favorite=maybe'),
    )

    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toMatchObject({ error: 'Invalid request' })
  })
})
