import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { CATALOG_UNREACHABLE_REASON, type CatalogEntry, catalogEntryReason } from '@/core/catalog'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import type * as TransientModule from '@/server/jobs/transient-offline'
import type * as GenerationsModule from '@/server/repos/generations'

import { record } from './helpers/history-records'

const endpoints = vi.hoisted(() => {
  return { ep1: endpoint('ep1') }
})

function endpoint(id: string): CustomEndpoint {
  return {
    id,
    label: id,
    badge: 'CU1',
    baseUrl: 'http://127.0.0.1:8188',
    enabled: true,
    pricing: { mode: 'model', usd: 0 },
    instanceId: 'pack-1',
    lastHealth: null,
  }
}

vi.mock('@/server/providers/custom/endpoint-source', () => {
  return {
    getEndpoint: async () => {
      return null
    },
    getEndpointsSync: () => {
      return [endpoints.ep1]
    },
    getEndpointSync: (id: string) => {
      return id === endpoints.ep1.id ? endpoints.ep1 : null
    },
    getEndpointToken: () => {
      return null
    },
    endpointQueueKey: (target: CustomEndpoint) => {
      return target.instanceId ?? target.id
    },
  }
})

const ROOT = path.join(os.tmpdir(), `offline-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

let generations: typeof GenerationsModule
let writeTransientOffline: typeof TransientModule.writeTransientOffline

beforeAll(async () => {
  await fs.mkdir(ROOT, { recursive: true })

  generations = await import('@/server/repos/generations')
  writeTransientOffline = (await import('@/server/jobs/transient-offline')).writeTransientOffline
})

afterAll(async () => {
  process.env.STORAGE_ROOT = PREVIOUS_ROOT

  await fs.rm(ROOT, { recursive: true, force: true })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('ComfyUI health probes', () => {
  it('shares one probe between concurrent callers', async () => {
    const fetchMock = vi.fn(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 20)
      })

      return new Response(JSON.stringify({ error: 'down' }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      })
    })

    vi.stubGlobal('fetch', fetchMock)

    const { runHealthProbe } = await import('@/server/providers/custom/health')

    const results = await Promise.all([
      runHealthProbe(endpoints.ep1),
      runHealthProbe(endpoints.ep1),
      runHealthProbe(endpoints.ep1),
    ])

    expect(results).toHaveLength(3)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

function hangingFetch(_url: string, init: RequestInit): Promise<Response> {
  return new Promise<Response>((_resolve, reject) => {
    init.signal?.addEventListener('abort', () => {
      reject(init.signal?.reason)
    })
  })
}

describe('endpoint request timeouts', () => {
  it('fails a hanging request at the timeout instead of waiting forever', async () => {
    const fetchMock = vi.fn(hangingFetch)

    vi.stubGlobal('fetch', fetchMock)

    const { customRequest } = await import('@/server/providers/custom/http')

    const started = Date.now()

    await expect(
      customRequest({
        endpoint: endpoints.ep1,
        path: '/api/v1/health',
        init: {},
        timeoutMs: 25,
      }),
    ).rejects.toBeDefined()

    expect(Date.now() - started).toBeLessThan(2_000)
  })
})

describe('offline generation', () => {
  it('keeps a running job active with an offline reason', async () => {
    const generation = record({ id: crypto.randomUUID(), createdAt: '2026-10-20T00:01:00.000Z' })

    await generations.saveGeneration({ ...generation, status: 'in_progress' })
    await writeTransientOffline(generation.id, new Error('fetch failed'))

    const saved = await generations.getGeneration(generation.id)

    expect(saved?.status).toBe('in_progress')
    expect(saved?.error).toContain('upai:comfy_unavailable:')
  })

  it('never reopens a finished job', async () => {
    const generation = record({ id: crypto.randomUUID(), createdAt: '2026-10-20T00:01:00.000Z' })

    await generations.saveGeneration({ ...generation, status: 'completed' })
    await writeTransientOffline(generation.id, new Error('fetch failed'))

    const saved = await generations.getGeneration(generation.id)

    expect(saved?.status).toBe('completed')
    expect(saved?.error).toBeUndefined()
  })
})

describe('catalog reason disables Generate', () => {
  const entry: CatalogEntry = {
    modelId: 'wan22',
    presetId: 'custom.cu1.wan22',
    provider: 'custom',
    status: 'available',
    reason: null,
    pricing: null,
    source: {
      kind: 'custom',
      instanceId: 'cu1',
      badge: 'CU1',
      workflowName: 'Wan',
      local: true,
    },
  }

  it('reports an unreachable endpoint so the button stays disabled', () => {
    expect(catalogEntryReason({ ...entry, status: 'unverified' })).toBe(CATALOG_UNREACHABLE_REASON)
  })
})

describe('record times', () => {
  it('stores UTC ISO and renders it in the local timezone', async () => {
    const { formatDate } = await import('@/lib/format')

    const iso = '2026-10-20T10:15:00.000Z'
    const local = new Date(iso)
    const hour = String(local.getHours()).padStart(2, '0')

    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    expect(formatDate(iso)).toContain(hour)
  })
})
