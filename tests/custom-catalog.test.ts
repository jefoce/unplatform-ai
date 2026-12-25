/* eslint-disable max-lines, max-lines-per-function -- catalog cases share one custom endpoint table */

import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import healthFixture from '../docs/protocol/upai-1/fixtures/health.json'
import imageFixture from '../docs/protocol/upai-1/fixtures/models-image.json'
import invalidFixture from '../docs/protocol/upai-1/fixtures/models-invalid.json'
import videoFixture from '../docs/protocol/upai-1/fixtures/models-video.json'
import {
  CATALOG_CHECKING_REASON,
  CATALOG_UNREACHABLE_REASON,
  type CatalogEntry,
  type ModelCatalog,
} from '../src/core/catalog'
import { CUSTOM_CATALOG_MIN_REFRESH_MS, MODEL_CATALOG_TTL_MS } from '../src/core/constants'
import { isVideoPreset } from '../src/core/presets/common/preset-kind'
import { CUSTOM_STALE_REASON } from '../src/core/presets/custom/shared'
import { UpaiHealthSchema, type UpaiModel, UpaiModelListSchema } from '../src/core/protocol/upai'
import { CUSTOM_TOKEN_MESSAGE } from '../src/core/providers/custom-messages'
import {
  type CustomEndpoint,
  type CustomEndpointPricing,
  CustomEndpointSchema,
} from '../src/core/schemas/custom-endpoint'
import pack from '../src/server/providers/mock/models-core-tools-pack.json'

const ROOT = await fs.mkdtemp(path.join(os.tmpdir(), 'cf-custom-catalog-'))
const DATA_DIR = path.join(ROOT, 'data')
const ENDPOINTS_FILE = path.join(DATA_DIR, 'endpoints.json')

vi.stubEnv('STORAGE_ROOT', ROOT)

vi.mock('@/server/secrets', () => {
  return {
    secretsReady: async () => {},
    secretsReadyForRead: async () => {},
    registerSecretsListener: () => {},
    getSecret: () => {
      return null
    },
  }
})

vi.mock('@/server/session', () => {
  return {
    hasSession: () => {
      return true
    },
  }
})

const providerMocks = vi.hoisted(() => {
  return {
    getPricing: vi.fn(async () => {
      return { skus: {}, listSkus: {}, discount: 0, source: 'fallback', fetchedAt: '' }
    }),
  }
})

vi.mock('@/server/providers/registry', () => {
  const provider = {
    getPricing: providerMocks.getPricing,
    isConfigured: () => {
      return false
    },
  }

  return {
    getVideoProvider: () => {
      return provider
    },
    getImageProvider: () => {
      return provider
    },
  }
})

vi.mock('@/core/providers/registry', () => {
  return {
    providerDescriptor: (id: string) => {
      return { id, label: 'OpenRouter' }
    },
  }
})

const {
  clearEndpointModelCache,
  isEndpointUnreachable,
  markEndpointUnreachable,
  readEndpointModels,
  writeEndpointModels,
} = await import('@/server/catalog/endpoint-model-cache')

const {
  clearModelCatalog,
  findImagePresetAny,
  findPresetAny,
  findVideoPresetAny,
  getModelCatalog,
} = await import('@/server/catalog/model-catalog')

const { clearCustomCatalog, ensureCustomCatalog, refreshCustomCatalog } =
  await import('@/server/catalog/model-catalog-custom')

const { recordHealthOk, __resetEndpointHealthForTests: resetHealth } =
  await import('@/server/health/endpoint-health')

const { probeEnabledEndpoints } = await import('@/server/health/endpoint-probe')
const { getHealth } = await import('@/server/health/health-store')

const { catalogFromModels } = await import('@/server/catalog/model-catalog-custom-entries')

const { GET } = await import('@/app/api/models/route')

const { getEndpointOverview } = await import('@/server/services/endpoint-overview')

const { testSucceeded } = await import('@/server/services/endpoint-test-result')

const RouteBodySchema = z.object({
  refreshError: z.string().nullable().optional(),
  entries: z.array(
    z
      .object({
        modelId: z.string(),
        presetId: z.string(),
        status: z.string(),
        reason: z.string().nullable(),
      })
      .loose(),
  ),
})

const VIDEO_MODELS = UpaiModelListSchema.parse(videoFixture).data
const IMAGE_MODELS = UpaiModelListSchema.parse(imageFixture).data
const INVALID_MODELS = UpaiModelListSchema.parse(invalidFixture).data

const PACK_MODELS = UpaiModelListSchema.parse(pack).data

const PACK_VIDEO = PACK_MODELS.filter((model) => {
  return model.kind === 'video'
})

const PACK_IMAGE = PACK_MODELS.filter((model) => {
  return model.kind === 'image'
})

function modelAt(models: readonly UpaiModel[], index: number): UpaiModel {
  const model = models[index]

  if (isNil(model)) {
    throw new Error(`Missing fixture model ${index}`)
  }

  return model
}

function customEndpoint(id: string, badge: string, isEnabled = true): CustomEndpoint {
  return CustomEndpointSchema.parse({
    id,
    label: id,
    badge,
    baseUrl: 'http://127.0.0.1:8188',
    enabled: isEnabled,
  })
}

function pricedEndpoint(id: string, badge: string, pricing: CustomEndpointPricing): CustomEndpoint {
  return CustomEndpointSchema.parse({
    id,
    label: id,
    badge,
    baseUrl: 'http://127.0.0.1:8188',
    pricing,
  })
}

function healthEndpoint(id: string, badge: string, maxUploadBytes: number): CustomEndpoint {
  return CustomEndpointSchema.parse({
    id,
    label: id,
    badge,
    baseUrl: 'http://127.0.0.1:8188',
    lastHealth: {
      protocol: 1,
      serverVersion: '0.43.0',
      maxRunning: 2,
      lanAllowed: true,
      authRequired: false,
      maxUploadBytes,
      checkedAt: new Date().toISOString(),
    },
  })
}

async function writeEndpoints(endpoints: readonly CustomEndpoint[]): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true })

  await fs.writeFile(
    ENDPOINTS_FILE,
    JSON.stringify({ version: 1, endpoints, badgeCounter: endpoints.length }),
  )
}

function mockModelFetch() {
  const mock = vi.fn(async (input: string | URL | Request) => {
    const url = String(input)
    const body = url.endsWith('/videos/models') ? videoFixture : imageFixture

    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    })
  })

  vi.stubGlobal('fetch', mock)

  return mock
}

interface ListFetchParams {
  video?: readonly unknown[]
  image?: readonly unknown[]
}

function mockListFetch(params: ListFetchParams) {
  const { video = [], image = [] } = params

  const mock = vi.fn(async (input: string | URL | Request) => {
    const url = String(input)
    const data = url.endsWith('/videos/models') ? video : image

    return jsonResponse({ version: 1, data })
  })

  vi.stubGlobal('fetch', mock)

  return mock
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

/** Same id with new caps, labels and description, as a workflow edit rewrites them. */
function changedVideoModel(base: UpaiModel): UpaiModel {
  return {
    ...base,
    description: 'Updated local workflow',
    capabilities: {
      ...base.capabilities,
      prompt: {
        required: true,
        max_chars: 1234,
        reference_label: '<Ref {n}>',
      },
      references: {
        image: { max: 0, required: 0 },
        video: { max: 0, required: 0 },
        audio: { max: 0, required: 0 },
      },
      resolutions: ['720p'],
      default_resolution: '720p',
      aspect_ratios: ['9:16'],
      default_aspect_ratio: '9:16',
    },
  }
}

function customEntries(entries: readonly CatalogEntry[]): CatalogEntry[] {
  return entries.filter((entry) => {
    return entry.source.kind === 'custom'
  })
}

function idsOf(entries: readonly CatalogEntry[]): string[] {
  return entries.map((entry) => {
    return entry.modelId
  })
}

/** Loads the custom catalog the way an awaited lookup does, then reads the catalog. */
async function getLoadedCatalog(): Promise<ModelCatalog> {
  await ensureCustomCatalog({ isRefresh: false })

  return getModelCatalog()
}

function catalogRequest(query = ''): Request {
  return new Request(`http://127.0.0.1:3000/api/models${query}`, {
    headers: { host: '127.0.0.1:3000' },
  })
}

function entryFor(entries: readonly CatalogEntry[], modelId: string): CatalogEntry {
  const entry = entries.find((item) => {
    return item.modelId === modelId || item.presetId === modelId
  })

  if (isNil(entry)) {
    throw new Error(`Missing catalog entry ${modelId}`)
  }

  return entry
}

beforeEach(() => {
  clearModelCatalog()
  clearEndpointModelCache()
  resetHealth()
  providerMocks.getPricing.mockClear()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await fs.rm(ROOT, { recursive: true, force: true })
})

describe('custom catalog', () => {
  it('adds enabled endpoint presets next to unchanged static entries', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const image = modelAt(IMAGE_MODELS, 0)
    const endpoint = customEndpoint('cat-basic', 'CU1')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'image', models: [image] })
    clearModelCatalog()
    mockListFetch({ video: [video], image: [image] })

    const catalog = await getLoadedCatalog()
    const custom = customEntries(catalog.entries)

    expect(custom).toHaveLength(2)

    expect(entryFor(custom, video.id)).toMatchObject({
      presetId: `custom.${endpoint.id}.${video.id}`,
      provider: 'custom',
      status: 'available',
      reason: null,
      source: {
        kind: 'custom',
        instanceId: endpoint.id,
        badge: 'CU1',
        workflowName: null,
        local: true,
      },
    })

    expect(entryFor(custom, image.id).source.local).toBe(true)

    const staticEntry = entryFor(catalog.entries, 'gemini-3.1-flash-image')

    expect(staticEntry.source).toEqual({
      kind: 'openrouter',
      instanceId: 'openrouter',
      badge: null,
      workflowName: null,
      local: false,
    })
  })

  it('carries the workflow name and the model pricing into the entry', async () => {
    const base = modelAt(VIDEO_MODELS, 0)

    const video: UpaiModel = {
      ...base,
      description: 'Local Wan workflow',
      pricing: { per_run_usd: 0.25 },
      workflow: { id: 'wan22', name: 'Wan 2.2' },
    }

    const endpoint = customEndpoint('cat-workflow', 'CU2')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()

    const entry = entryFor(customEntries((await getLoadedCatalog()).entries), video.id)

    expect(entry.source.workflowName).toBe('Wan 2.2')
    expect(entry.preset?.workflowName).toBe('Wan 2.2')
    expect(entry.preset?.description).toBe('Local Wan workflow')
    expect(entry.pricing?.skus.per_run).toBe(0.25)
  })

  it('marks a stale model available with the workflow hint', async () => {
    const base = modelAt(VIDEO_MODELS, 0)
    const video: UpaiModel = { ...base, status: 'stale', status_reason: 'workflow is newer' }
    const endpoint = customEndpoint('cat-stale', 'CU3')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()
    mockListFetch({ video: [video] })

    const entry = entryFor(customEntries((await getLoadedCatalog()).entries), video.id)

    expect(entry.status).toBe('available')
    expect(entry.reason).toBe(CUSTOM_STALE_REASON)
  })

  it('carries the mapped preset on the entry', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = customEndpoint('cat-preset', 'CU9')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()

    const entry = entryFor(customEntries((await getLoadedCatalog()).entries), video.id)

    expect(entry.preset).toMatchObject({
      id: `custom.${endpoint.id}.${video.id}`,
      title: video.name,
      family: 'custom',
    })
  })

  it('uses the endpoint price override for the entry fallback', async () => {
    const base = modelAt(VIDEO_MODELS, 0)
    const model: UpaiModel = { ...base, pricing: { per_run_usd: 0.25 } }
    const free = pricedEndpoint('cat-price-free', 'CUA', { mode: 'free', usd: 3 })
    const perRun = pricedEndpoint('cat-price-run', 'CUB', { mode: 'perRun', usd: 2 })
    const perSecond = pricedEndpoint('cat-price-sec', 'CUC', { mode: 'perSecond', usd: 5 })

    await writeEndpoints([free, perRun, perSecond])

    for (const endpoint of [free, perRun, perSecond]) {
      await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [model] })
    }

    clearModelCatalog()

    const entries = customEntries((await getLoadedCatalog()).entries)

    expect(entryFor(entries, `custom.${free.id}.${model.id}`).pricing?.skus.per_run).toBe(0)
    expect(entryFor(entries, `custom.${perRun.id}.${model.id}`).pricing?.skus.per_run).toBe(2)
    expect(entryFor(entries, `custom.${perSecond.id}.${model.id}`).pricing?.skus.per_run).toBe(5)
  })

  it('carries the endpoint max upload size into the reference limits', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const maxUploadBytes = 12 * 1024 * 1024
    const endpoint = healthEndpoint('cat-upload', 'CUD', maxUploadBytes)

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()

    const entry = entryFor(customEntries((await getLoadedCatalog()).entries), video.id)
    const preset = entry.preset

    if (isNil(preset) || !isVideoPreset(preset)) {
      throw new Error('Expected a video preset')
    }

    expect(preset.referenceLimits?.video?.maxBytes).toBe(maxUploadBytes)
    expect(preset.referenceLimits?.audio?.maxBytes).toBe(maxUploadBytes)
  })

  it('marks an invalid model invalid with its status reason', async () => {
    const invalid = modelAt(INVALID_MODELS, 0)
    const endpoint = customEndpoint('cat-invalid', 'CU4')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'image', models: [invalid] })
    clearModelCatalog()
    mockListFetch({ image: [invalid] })

    const entry = entryFor(customEntries((await getLoadedCatalog()).entries), invalid.id)

    expect(entry.status).toBe('invalid')
    expect(entry.reason).toBe('node class KSampler is not installed')
  })

  it('keeps a model with an unknown status and skips malformed entries', async () => {
    const first = modelAt(VIDEO_MODELS, 0)
    const second = modelAt(VIDEO_MODELS, 1)
    const endpoint = customEndpoint('cat-malformed', 'CUM')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await writeEndpoints([endpoint])

    const data: unknown[] = [
      first,
      null,
      '',
      42,
      { ...first, id: 'bad-kind', kind: 'audio' },
      { ...second, id: 'bad-status', status: 'deprecated' },
      second,
    ]

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const isVideo = String(input).endsWith('/videos/models')

        return jsonResponse({ version: 1, data: isVideo ? data : [] })
      }),
    )

    const entries = customEntries((await getLoadedCatalog()).entries)

    expect(idsOf(entries)).toEqual([first.id, 'bad-status', second.id])

    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/^\[upai\] skipped model bad-kind: kind: /),
    )

    warn.mockRestore()
  })

  it('marks a model missing after a successful fetch drops it', async () => {
    const first = modelAt(VIDEO_MODELS, 0)
    const second = modelAt(VIDEO_MODELS, 1)
    const endpoint = customEndpoint('cat-missing', 'CU5')

    await writeEndpoints([endpoint])

    await writeEndpointModels({
      endpointId: endpoint.id,
      kind: 'video',
      models: [first, second],
    })

    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [first] })
    clearModelCatalog()
    mockListFetch({ video: [first] })

    const entry = entryFor(customEntries((await getLoadedCatalog()).entries), second.id)

    expect(entry.status).toBe('missing')
    expect(entry.reason).toBe('This workflow is gone from ComfyUI.')
  })

  it('keeps the last good list missing and shows the empty hint when both lists go empty', async () => {
    const first = modelAt(VIDEO_MODELS, 0)
    const second = modelAt(VIDEO_MODELS, 1)
    const image = modelAt(IMAGE_MODELS, 0)
    const endpoint = customEndpoint('cat-empty', 'CUE')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [first, second] })
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'image', models: [image] })
    clearModelCatalog()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    mockListFetch({ video: [], image: [] })

    const catalog = await ensureCustomCatalog({ isRefresh: true, isForce: true })

    expect(warn).toHaveBeenCalledWith(
      `[endpoint-models] ${endpoint.id} served 0 image and 0 video models (had 1 and 2)`,
    )

    warn.mockRestore()

    const entries = customEntries(catalog.entries)

    expect(entryFor(entries, first.id)).toMatchObject({
      status: 'missing',
      reason: 'This workflow is gone from ComfyUI.',
    })

    expect(entryFor(entries, image.id)).toMatchObject({
      status: 'missing',
      reason: 'This workflow is gone from ComfyUI.',
    })

    expect(catalog.endpointNotices).toEqual([
      {
        endpointId: endpoint.id,
        badge: 'CUE',
        message: 'Connected, but ComfyUI serves no models. Check the UPAI workflows in ComfyUI.',
      },
    ])

    const cache = await readEndpointModels(endpoint.id)

    expect(
      cache?.video.map((item) => {
        return item.id
      }),
    ).toEqual([first.id, second.id])

    expect(
      cache?.image.map((item) => {
        return item.id
      }),
    ).toEqual([image.id])

    const overview = await getEndpointOverview()

    expect(overview.endpoints[0]?.servesNoModels).toBe(true)
  })

  it('drops the last good list once the missing grace period ends', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = customEndpoint('cat-empty-expiry', 'CUZ')

    await writeEndpoints([endpoint])
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()
    mockListFetch({ video: [], image: [] })
    await ensureCustomCatalog({ isRefresh: true, isForce: true })
    vi.setSystemTime(new Date('2026-02-02T00:00:00Z'))
    clearEndpointModelCache()

    const cache = await readEndpointModels(endpoint.id)

    expect(cache?.video).toEqual([])
    expect(cache?.image).toEqual([])
  })

  it('reports skipped malformed models on the endpoint overview with their reasons', async () => {
    const valid = modelAt(VIDEO_MODELS, 0)
    const broken = { ...valid, id: 'bad-kind', kind: 'audio' }
    const endpoint = customEndpoint('cat-skip-reason', 'CUS')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await writeEndpoints([endpoint])
    clearModelCatalog()
    mockListFetch({ video: [valid, broken], image: [] })

    await getLoadedCatalog()

    expect(warn).toHaveBeenCalledWith(
      expect.stringMatching(/^\[upai\] skipped model bad-kind: kind: /),
    )

    const overview = await getEndpointOverview()
    const skipped = overview.endpoints[0]?.skippedModels ?? []

    expect(skipped).toHaveLength(1)
    expect(skipped[0]).toMatchObject({ id: 'bad-kind' })
    expect(skipped[0]?.reason).toContain('kind: ')

    warn.mockRestore()
  })

  it('marks entries unverified until the endpoint is verified', () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = customEndpoint('cat-checking', 'CUY')

    const before = entryFor(
      catalogFromModels({ endpoint, video: [video], image: [], isUnreachable: false }).entries,
      video.id,
    )

    expect(before.status).toBe('unverified')
    expect(before.reason).toBe(CATALOG_CHECKING_REASON)

    recordHealthOk(endpoint.id)

    const after = entryFor(
      catalogFromModels({ endpoint, video: [video], image: [], isUnreachable: false }).entries,
      video.id,
    )

    expect(after.status).toBe('available')
  })

  it('marks every cached model unverified while the endpoint is unreachable', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = customEndpoint('cat-offline', 'CU6')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()
    recordHealthOk(endpoint.id)
    markEndpointUnreachable(endpoint.id)

    const entry = entryFor(customEntries((await getLoadedCatalog()).entries), video.id)

    expect(entry.status).toBe('unverified')
    expect(entry.reason).toBe('ComfyUI is not reachable.')
  })

  it('marks the cached model available again after the endpoint recovers', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = customEndpoint('cat-recover', 'CU8')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()
    markEndpointUnreachable(endpoint.id)

    const before = entryFor(customEntries((await getLoadedCatalog()).entries), video.id)

    expect(before.status).toBe('unverified')

    mockListFetch({ video: [video] })

    const after = entryFor(
      customEntries((await ensureCustomCatalog({ isRefresh: true, isForce: true })).entries),
      video.id,
    )

    expect(after.status).toBe('available')
    expect(getHealth(endpoint.id)?.state).toBe('ok')
  })

  it('hides the presets of a disabled endpoint', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = customEndpoint('cat-disabled', 'CU7')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()
    await writeEndpoints([customEndpoint('cat-disabled', 'CU7', false)])
    clearModelCatalog()

    expect(customEntries((await getLoadedCatalog()).entries)).toEqual([])
  })

  it('fetches both lists when a tested endpoint has no cache', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = healthEndpoint('cat-net-new', 'CUF', 1000)

    await writeEndpoints([endpoint])
    const fetchMock = mockModelFetch()

    clearModelCatalog()

    const entries = customEntries((await getLoadedCatalog()).entries)

    expect(entryFor(entries, video.id).status).toBe('available')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(await readEndpointModels(endpoint.id)).not.toBeNull()
  })

  it('loads custom entries on the first call without a prior refresh', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = customEndpoint('cat-cold', 'CUV')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()
    mockListFetch({ video: [video] })

    const catalog = await ensureCustomCatalog({ isRefresh: false })

    expect(catalog.entries).toHaveLength(1)
    expect(catalog.entries[0]?.presetId).toBe(`custom.${endpoint.id}.${video.id}`)
  })

  it('refreshes a stale cache behind a normal request', async () => {
    const first = modelAt(VIDEO_MODELS, 0)
    const second = modelAt(VIDEO_MODELS, 1)
    const endpoint = customEndpoint('cat-stale-cache', 'CUU')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [first] })
    clearModelCatalog()

    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    mockListFetch({ video: [first] })

    const cold = await getModelCatalog()

    expect(idsOf(customEntries(cold.entries))).toContain(first.id)

    vi.setSystemTime(new Date(Date.now() + MODEL_CATALOG_TTL_MS + 1))
    const fetchMock = mockListFetch({ video: [first, second] })

    const cached = await getModelCatalog()

    expect(idsOf(customEntries(cached.entries))).not.toContain(second.id)

    await refreshCustomCatalog()

    expect(fetchMock).toHaveBeenCalledTimes(2)

    const after = await getModelCatalog()

    expect(idsOf(customEntries(after.entries))).toContain(second.id)
  })

  it('marks an endpoint ok after the picker fetches its models', async () => {
    const endpoint = customEndpoint('cat-health-ok', 'CUK')

    await writeEndpoints([endpoint])
    mockModelFetch()
    clearModelCatalog()

    await getLoadedCatalog()

    expect(getHealth(endpoint.id)?.state).toBe('ok')
  })

  it('keeps the cached list available after one failed fetch', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = healthEndpoint('cat-net-fail', 'CUG', 1000)

    await writeEndpoints([endpoint])
    recordHealthOk(endpoint.id)

    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    vi.setSystemTime(new Date('2026-01-01T00:02:00Z'))
    clearModelCatalog()

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed')
      }),
    )

    const entries = customEntries((await getLoadedCatalog()).entries)

    expect(entryFor(entries, video.id).status).toBe('available')
    expect(getHealth(endpoint.id)?.state).toBe('ok')
    expect(isEndpointUnreachable(endpoint.id)).toBe(false)
  })

  it('keeps cached models available when the model list times out once', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = customEndpoint('cat-timeout', 'CUT')

    await writeEndpoints([endpoint])
    recordHealthOk(endpoint.id)

    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    vi.setSystemTime(new Date(Date.now() + MODEL_CATALOG_TTL_MS + 1))
    clearModelCatalog()

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        const error = new Error('Request timed out')

        error.name = 'TimeoutError'

        throw error
      }),
    )

    const entries = customEntries((await getLoadedCatalog()).entries)

    expect(entryFor(entries, video.id).status).toBe('available')
    expect(getHealth(endpoint.id)?.state).toBe('ok')
    expect(isEndpointUnreachable(endpoint.id)).toBe(false)
  })

  it('fetches both lists for an untested endpoint with a stale cache', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = customEndpoint('cat-net-off', 'CUH')

    await writeEndpoints([endpoint])

    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    vi.setSystemTime(new Date('2026-01-01T00:02:00Z'))
    clearModelCatalog()

    const fetchMock = mockModelFetch()

    const entries = customEntries((await getLoadedCatalog()).entries)

    expect(entryFor(entries, video.id).status).toBe('available')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('returns fresh entries on a forced refresh', async () => {
    const first = modelAt(VIDEO_MODELS, 0)
    const second = modelAt(VIDEO_MODELS, 1)
    const endpoint = customEndpoint('cat-explicit', 'CUS')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [first] })
    clearModelCatalog()
    mockListFetch({ video: [first] })
    await ensureCustomCatalog({ isRefresh: false })

    const fetchMock = mockListFetch({ video: [first, second] })
    const data = await ensureCustomCatalog({ isRefresh: true, isForce: true })

    expect(idsOf(customEntries(data.entries))).toContain(second.id)
    expect(entryFor(data.entries, second.id).status).toBe('available')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('skips an automatic refresh while the custom cache is young', async () => {
    const first = modelAt(VIDEO_MODELS, 0)
    const second = modelAt(VIDEO_MODELS, 1)
    const endpoint = customEndpoint('cat-auto-young', 'CUT')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [first] })
    clearModelCatalog()

    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    mockListFetch({ video: [first] })
    await ensureCustomCatalog({ isRefresh: false })

    const fetchMock = mockListFetch({ video: [first, second] })
    const data = await ensureCustomCatalog({ isRefresh: true })

    expect(fetchMock).not.toHaveBeenCalled()
    expect(idsOf(customEntries(data.entries))).not.toContain(second.id)
  })

  it('refreshes automatically after the minimum gap', async () => {
    const first = modelAt(VIDEO_MODELS, 0)
    const second = modelAt(VIDEO_MODELS, 1)
    const endpoint = customEndpoint('cat-auto-old', 'CUO')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [first] })
    clearModelCatalog()

    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    mockListFetch({ video: [first] })
    await ensureCustomCatalog({ isRefresh: false })

    vi.setSystemTime(new Date(Date.now() + CUSTOM_CATALOG_MIN_REFRESH_MS + 1))
    const fetchMock = mockListFetch({ video: [first, second] })
    const data = await ensureCustomCatalog({ isRefresh: true })

    expect(idsOf(customEntries(data.entries))).toContain(second.id)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('returns the changed capabilities of the same model after the minimum gap', async () => {
    const first = modelAt(VIDEO_MODELS, 0)
    const changed = changedVideoModel(first)
    const endpoint = customEndpoint('cat-auto-caps', 'CUC')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [first] })
    clearModelCatalog()

    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    mockListFetch({ video: [first] })
    await ensureCustomCatalog({ isRefresh: false })

    vi.setSystemTime(new Date(Date.now() + CUSTOM_CATALOG_MIN_REFRESH_MS + 1))
    mockListFetch({ video: [changed] })

    const data = await ensureCustomCatalog({ isRefresh: true })
    const preset = entryFor(customEntries(data.entries), changed.id).preset

    expect(preset).toMatchObject({
      description: 'Updated local workflow',
      resolutions: ['720p'],
      defaultResolution: '720p',
      aspectRatios: ['9:16'],
      defaultAspectRatio: '9:16',
      refLabel: '<Ref {n}>',
      refLabels: { image: '<Ref {n}>', video: '<Ref {n}>', audio: '<Ref {n}>' },
    })

    if (isNil(preset) || !isVideoPreset(preset)) {
      throw new Error('Expected a video preset')
    }

    expect(preset.references.image).toBe(0)
  })

  it('returns the changed capabilities on a forced refresh while young', async () => {
    const first = modelAt(VIDEO_MODELS, 0)
    const changed = changedVideoModel(first)
    const endpoint = customEndpoint('cat-force-caps', 'CUF')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [first] })
    clearModelCatalog()

    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    mockListFetch({ video: [first] })
    await ensureCustomCatalog({ isRefresh: false })

    mockListFetch({ video: [changed] })

    const data = await ensureCustomCatalog({ isRefresh: true, isForce: true })
    const preset = entryFor(customEntries(data.entries), changed.id).preset

    if (isNil(preset) || !isVideoPreset(preset)) {
      throw new Error('Expected a video preset')
    }

    expect(preset.references.image).toBe(0)
    expect(preset.resolutions).toEqual(['720p'])
    expect(preset.aspectRatios).toEqual(['9:16'])
    expect(preset.description).toBe('Updated local workflow')
  })

  it('clears the stale reason when the same model turns ready', async () => {
    const ready = modelAt(VIDEO_MODELS, 0)
    const stale: UpaiModel = { ...ready, status: 'stale', status_reason: 'workflow is newer' }
    const endpoint = customEndpoint('cat-stale-ready', 'CUS')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [stale] })
    recordHealthOk(endpoint.id)
    clearModelCatalog()

    const before = entryFor(customEntries((await getLoadedCatalog()).entries), ready.id)

    expect(before.status).toBe('available')
    expect(before.reason).toBe(CUSTOM_STALE_REASON)

    mockListFetch({ video: [ready] })

    const after = entryFor(
      customEntries((await ensureCustomCatalog({ isRefresh: true, isForce: true })).entries),
      ready.id,
    )

    expect(after.status).toBe('available')
    expect(after.reason).toBeNull()
  })

  it('drops a renamed workflow and lists the new id after a refresh', async () => {
    const old = modelAt(VIDEO_MODELS, 0)

    const fresh: UpaiModel = {
      ...modelAt(VIDEO_MODELS, 1),
      id: 'wan30-i2v',
      name: 'Wan 3.0 I2V (local)',
    }

    const endpoint = customEndpoint('cat-renamed', 'CUR')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [old] })
    clearModelCatalog()

    expect(idsOf(customEntries((await getLoadedCatalog()).entries))).toContain(old.id)

    mockListFetch({ video: [fresh] })

    const after = customEntries(
      (await ensureCustomCatalog({ isRefresh: true, isForce: true })).entries,
    )

    expect(entryFor(after, old.id)).toMatchObject({
      status: 'missing',
      reason: 'This workflow is gone from ComfyUI.',
    })

    expect(entryFor(after, fresh.id).status).toBe('available')
  })

  it('forces a refresh even while the custom cache is young', async () => {
    const first = modelAt(VIDEO_MODELS, 0)
    const second = modelAt(VIDEO_MODELS, 1)
    const endpoint = customEndpoint('cat-auto-force', 'CUF')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [first] })
    clearModelCatalog()

    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
    mockListFetch({ video: [first] })
    await ensureCustomCatalog({ isRefresh: false })

    const fetchMock = mockListFetch({ video: [first, second] })
    const data = await ensureCustomCatalog({ isRefresh: true, isForce: true })

    expect(idsOf(customEntries(data.entries))).toContain(second.id)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('reloads when a clear lands during a cold load', async () => {
    const first = modelAt(VIDEO_MODELS, 0)
    const second = modelAt(VIDEO_MODELS, 1)
    const endpoint = customEndpoint('cat-clear-race', 'CUW')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [first] })
    clearModelCatalog()

    const deferred: Array<(response: Response) => void> = []
    let hasCleared = false

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        if (!hasCleared) {
          return new Promise<Response>((resolve) => {
            deferred.push(resolve)
          })
        }

        const url = String(input)
        const data = url.endsWith('/videos/models') ? [second] : []

        return jsonResponse({ version: 1, data })
      }),
    )

    const pendingCatalog = ensureCustomCatalog({ isRefresh: false })

    await vi.waitFor(() => {
      expect(deferred).toHaveLength(2)
    })

    clearCustomCatalog()
    hasCleared = true

    for (const resolve of deferred) {
      resolve(jsonResponse({ version: 1, data: [] }))
    }

    const data = await pendingCatalog

    expect(idsOf(customEntries(data.entries))).toContain(second.id)
    expect(customEntries(data.entries)).not.toHaveLength(0)
  })
})

describe('GET /api/models', () => {
  it('returns a changed custom model on a forced refresh', async () => {
    const first = modelAt(VIDEO_MODELS, 0)
    const second = modelAt(VIDEO_MODELS, 1)
    const endpoint = customEndpoint('cat-route-changed', 'CUI', true)

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [first] })
    clearModelCatalog()
    mockListFetch({ video: [first] })
    await ensureCustomCatalog({ isRefresh: false })

    mockListFetch({ video: [first, second] })

    const response = await GET(catalogRequest('?refresh=1&force=1'))
    const body = RouteBodySchema.parse(await response.json())

    expect(response.status).toBe(200)

    const entry = body.entries.find((item) => {
      return item.modelId === second.id
    })

    expect(entry?.status).toBe('available')
  })

  it('skips the fetch on an automatic refresh while the cache is young', async () => {
    const first = modelAt(VIDEO_MODELS, 0)
    const endpoint = customEndpoint('cat-route-young', 'CUR', true)

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [first] })
    clearModelCatalog()
    mockListFetch({ video: [first] })
    await ensureCustomCatalog({ isRefresh: false })

    const fetchMock = vi.fn()

    vi.stubGlobal('fetch', fetchMock)

    const response = await GET(catalogRequest('?refresh=1'))

    expect(response.status).toBe(200)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('awaits the custom refresh and reports the unreachable endpoint', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = healthEndpoint('cat-route-force', 'CUI', 1000)

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()
    mockListFetch({ video: [video] })
    await ensureCustomCatalog({ isRefresh: false })

    const fetchMock = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })

    vi.stubGlobal('fetch', fetchMock)

    await GET(catalogRequest('?refresh=1&force=1'))

    const response = await GET(catalogRequest('?refresh=1&force=1'))
    const body = RouteBodySchema.parse(await response.json())

    expect(response.status).toBe(200)
    expect(fetchMock).toHaveBeenCalled()
    expect(getHealth(endpoint.id)?.state).toBe('unreachable')

    const entry = body.entries.find((item) => {
      return item.modelId === video.id
    })

    expect(entry?.status).toBe('unverified')
    expect(body.refreshError).toBe(CATALOG_UNREACHABLE_REASON)
  })

  it('serves a fresh cache without a fetch when refresh is absent', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = healthEndpoint('cat-route-fresh', 'CUJ', 1000)

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()
    mockListFetch({ video: [video] })
    await ensureCustomCatalog({ isRefresh: false })

    const fetchMock = vi.fn()

    vi.stubGlobal('fetch', fetchMock)

    const response = await GET(catalogRequest())
    const body = RouteBodySchema.parse(await response.json())

    expect(response.status).toBe(200)
    expect(fetchMock).not.toHaveBeenCalled()

    const entry = body.entries.find((item) => {
      return item.modelId === video.id
    })

    expect(entry?.status).toBe('available')
  })
})

describe('findPresetAny', () => {
  it('resolves static presets with the static source', async () => {
    const found = await findPresetAny('wan-3.0')

    expect(found?.preset.id).toBe('wan-3.0')
    expect(found?.source.kind).toBe('openrouter')
    expect(found?.source.instanceId).toBe('openrouter')
  })

  it('resolves a custom preset with its endpoint source', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = customEndpoint('cat-find', 'CU8')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()

    const found = await findPresetAny(`custom.${endpoint.id}.${video.id}`)

    expect(found?.preset.id).toBe(`custom.${endpoint.id}.${video.id}`)
    expect(found?.preset.title).toBe(video.name)

    expect(found?.source).toMatchObject({
      kind: 'custom',
      instanceId: endpoint.id,
      badge: 'CU8',
      local: true,
    })
  })

  it('returns null for an unknown preset', async () => {
    expect(await findPresetAny('custom.unknown.model')).toBeNull()
  })

  it('returns null for a removed workflow after a refresh', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = customEndpoint('cat-removed', 'CUR')
    const presetId = `custom.${endpoint.id}.${video.id}`

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()
    mockListFetch({ video: [video] })

    expect(await findPresetAny(presetId)).not.toBeNull()

    await writeEndpoints([customEndpoint('cat-removed', 'CUR', false)])
    await refreshCustomCatalog()

    expect(await findPresetAny(presetId)).toBeNull()
  })
})

describe('find preset by kind', () => {
  it('resolves custom video and image presets and rejects the other kind', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const image = modelAt(IMAGE_MODELS, 0)
    const endpoint = customEndpoint('cat-kind', 'CUE')
    const videoId = `custom.${endpoint.id}.${video.id}`
    const imageId = `custom.${endpoint.id}.${image.id}`

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'image', models: [image] })
    clearModelCatalog()

    expect((await findVideoPresetAny(videoId))?.id).toBe(videoId)
    expect((await findImagePresetAny(imageId))?.id).toBe(imageId)
    expect(await findVideoPresetAny(imageId)).toBeNull()
    expect(await findImagePresetAny(videoId)).toBeNull()
  })
})

describe('catalog probe outcomes', () => {
  it('marks cached entries unverified when the boot probe fails', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = customEndpoint('cat-probe-down', 'CUP')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed')
      }),
    )

    await probeEnabledEndpoints()

    const entry = entryFor(customEntries((await getLoadedCatalog()).entries), video.id)

    expect(entry.status).toBe('unverified')
    expect(entry.reason).toBe(CATALOG_UNREACHABLE_REASON)
  })

  it('marks cached entries unverified with the token message on 401', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const endpoint = customEndpoint('cat-probe-auth', 'CUV')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: [video] })
    clearModelCatalog()

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(null, { status: 401 })
      }),
    )

    await probeEnabledEndpoints()

    const entry = entryFor(customEntries((await getLoadedCatalog()).entries), video.id)

    expect(entry.status).toBe('unverified')
    expect(entry.reason).toBe(CUSTOM_TOKEN_MESSAGE)
  })

  it('marks entries available after a successful boot probe', async () => {
    const endpoint = customEndpoint('cat-probe-ok', 'CUW')

    await writeEndpoints([endpoint])
    clearModelCatalog()

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input)

        if (url.endsWith('/health')) {
          return jsonResponse(healthFixture)
        }

        return jsonResponse(url.endsWith('/videos/models') ? videoFixture : imageFixture)
      }),
    )

    await probeEnabledEndpoints()

    const entries = customEntries((await getLoadedCatalog()).entries)

    expect(entries.length).toBeGreaterThan(0)

    expect(
      entries.every((entry) => {
        return entry.status === 'available'
      }),
    ).toBe(true)
  })
})

describe('tool role models in settings and prices', () => {
  it('keeps a cache saved before the filter out of the presets', async () => {
    const endpoint = customEndpoint('cat-tools', 'CUT')

    await writeEndpoints([endpoint])
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: PACK_VIDEO })
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'image', models: PACK_IMAGE })
    clearModelCatalog()

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline')
      }),
    )

    const catalog = await getLoadedCatalog()

    expect(customEntries(catalog.entries)).toEqual([])

    for (const model of PACK_MODELS) {
      const presetId = `custom.${endpoint.id}.${model.id}`

      expect(await findVideoPresetAny(presetId)).toBeNull()
      expect(await findImagePresetAny(presetId)).toBeNull()
    }
  })

  it('counts only generation models in the settings rows', async () => {
    const video = modelAt(VIDEO_MODELS, 0)
    const image = modelAt(IMAGE_MODELS, 0)
    const endpoint = customEndpoint('cat-count', 'CUC')

    await writeEndpoints([endpoint])

    await writeEndpointModels({
      endpointId: endpoint.id,
      kind: 'video',
      models: [video, ...PACK_VIDEO],
    })

    await writeEndpointModels({
      endpointId: endpoint.id,
      kind: 'image',
      models: [image, ...PACK_IMAGE],
    })

    clearModelCatalog()

    const overview = await getEndpointOverview()

    expect(overview.endpoints[0]).toMatchObject({ videoCount: 1, imageCount: 1 })
  })

  it('counts only generation models in the endpoint test result', () => {
    const health = UpaiHealthSchema.parse(healthFixture)
    const endpoint = healthEndpoint('cat-test', 'CUE', 0)
    const lastHealth = endpoint.lastHealth

    if (isNil(lastHealth)) {
      throw new Error('The test endpoint has no health')
    }

    const result = testSucceeded({
      endpointId: endpoint.id,
      baseUrl: endpoint.baseUrl,
      health,
      video: [modelAt(VIDEO_MODELS, 0), ...PACK_VIDEO],
      image: [modelAt(IMAGE_MODELS, 0), ...PACK_IMAGE],
      skipped: [],
      lastHealth,
      isInstanceReset: false,
    })

    expect(result.videoCount).toBe(1)
    expect(result.imageCount).toBe(1)
  })
})
