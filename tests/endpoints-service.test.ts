import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/* eslint-disable max-lines -- one service suite covers tokens, health and test mapping */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import type { EndpointInput } from '@/core/api/endpoints'
import { FETCH_TIMEOUTS } from '@/core/constants'
import type { JobStatus } from '@/core/schemas/generation-record'
import type * as EndpointsRepo from '@/server/repos/endpoints'
import type * as EndpointHealthService from '@/server/services/endpoint-health'
import type * as EndpointOverviewService from '@/server/services/endpoint-overview'
import type * as EndpointSaveService from '@/server/services/endpoint-save'
import type * as EndpointTestService from '@/server/services/endpoint-test'
import type * as EndpointTestCacheService from '@/server/services/endpoint-test-cache'

import { storedRecord } from './helpers/stored-record'

const ROOT = path.join(os.tmpdir(), `cf-endpoints-service-${process.pid}-${Date.now()}`)
const PREVIOUS_ROOT = process.env.STORAGE_ROOT

process.env.STORAGE_ROOT = ROOT

const HEALTH = {
  protocol: 1,
  server: 'comfyui',
  server_version: '0.43.0',
  implementation: 'unplatform-ai-provider-node',
  implementation_version: '0.1.0',
  auth_required: false,
  lan_allowed: true,
  max_upload_bytes: 100,
  upload_quota_bytes: 1000,
  instance_id: '11111111-1111-4111-8111-111111111111',
  max_running: 2,
}

const LAST_HEALTH = {
  protocol: 1,
  serverVersion: '0.43.0',
  maxRunning: 2,
  lanAllowed: true,
  authRequired: false,
  maxUploadBytes: 100,
  resultDelete: false,
  checkedAt: '2024-01-01T00:00:00.000Z',
}

async function loadSecrets() {
  return import('@/server/secrets')
}

type SecretsPromise = ReturnType<typeof loadSecrets>

type SecretsModule = Awaited<SecretsPromise>

let service: typeof EndpointSaveService
let overviewService: typeof EndpointOverviewService
let testCacheService: typeof EndpointTestCacheService
let testService: typeof EndpointTestService
let healthService: typeof EndpointHealthService
let repo: typeof EndpointsRepo
let secrets: SecretsModule
let testIndex = 0

beforeAll(async () => {
  secrets = await loadSecrets()
  secrets.__setSecretsBackendForTests((await import('./helpers/secrets')).memoryBackend())
  await secrets.secretsReady()

  service = await import('@/server/services/endpoint-save')
  overviewService = await import('@/server/services/endpoint-overview')
  testCacheService = await import('@/server/services/endpoint-test-cache')
  testService = await import('@/server/services/endpoint-test')
  healthService = await import('@/server/services/endpoint-health')
  repo = await import('@/server/repos/endpoints')
})

beforeEach(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })
  await fs.mkdir(path.join(ROOT, 'data'), { recursive: true })
  await secrets.setSecrets({ CUSTOM_ENDPOINT_TOKENS: null })

  healthService.__resetEndpointHealthForTests()
  testCacheService.__resetEndpointTestsForTests()
  testIndex += 1
})

afterEach(() => {
  vi.unstubAllGlobals()
})

afterAll(async () => {
  await fs.rm(ROOT, { recursive: true, force: true })

  if (PREVIOUS_ROOT === undefined) {
    delete process.env.STORAGE_ROOT

    return
  }

  process.env.STORAGE_ROOT = PREVIOUS_ROOT
})

function endpoint(label: string, token?: string): EndpointInput {
  return {
    id: null,
    label,
    badge: null,
    baseUrl: 'http://127.0.0.1:8188',
    enabled: true,
    pricing: { mode: 'model', usd: 0 },
    instanceId: null,
    lastHealth: null,
    token,
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function mockHealthyFetch(): void {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL | Request) => {
      if (String(input).endsWith('/health')) {
        return jsonResponse(HEALTH)
      }

      return jsonResponse({ data: [] })
    }),
  )
}

describe('token storage', () => {
  it('rejects a token map over the secret limit without saving tokens', async () => {
    const endpoints = Array.from({ length: 50 }, (_, index) => {
      return endpoint(`Endpoint ${index}`, 'x'.repeat(100))
    })

    await expect(service.saveEndpoints({ endpoints })).rejects.toMatchObject({
      status: 400,
      message: 'Too many endpoint tokens',
    })

    const tokens = await import('@/server/services/endpoint-tokens')

    expect(tokens.readTokenMap()).toEqual({})
  })

  it('stores a token, shows the last four and removes it with the endpoint', async () => {
    const saved = await service.saveEndpoints({ endpoints: [endpoint('Studio', 'abcd1234')] })
    const entry = saved.endpoints[0]

    expect(entry).toBeDefined()
    expect(entry?.tokenHint).toBe('1234')
    expect(entry?.hasToken).toBe(true)

    expect(
      (await import('@/server/services/endpoint-tokens')).readEndpointToken(entry?.id ?? ''),
    ).toBe('abcd1234')

    const cacheFile = repo.endpointModelsFile(entry?.id ?? '')

    await fs.mkdir(path.dirname(cacheFile), { recursive: true })
    await fs.writeFile(cacheFile, JSON.stringify({ video: [{}], image: [{}, {}] }))
    await service.saveEndpoints({ endpoints: [] })

    expect(
      (await import('@/server/services/endpoint-tokens')).readEndpointToken(entry?.id ?? ''),
    ).toBeNull()

    await expect(fs.stat(cacheFile)).rejects.toMatchObject({ code: 'ENOENT' })
  })
})

describe('endpoint removal', () => {
  it('drops the endpoint from the file and fails its running job', async () => {
    const saved = await service.saveEndpoints({ endpoints: [endpoint('Studio')] })
    const id = saved.endpoints[0]?.id ?? ''
    const recordId = '77777777-7777-4777-8777-777777777777'
    const generations = await import('@/server/repos/generations')

    await generations.saveGeneration(
      storedRecord(recordId, {
        provider: 'custom',
        status: 'in_progress',
        source: {
          kind: 'custom',
          instanceId: id,
          badge: 'CU1',
          presetTitle: 'Wan',
          workflowName: null,
          endpointLabel: 'Studio',
          local: true,
        },
        job: { id: 'job-1', submittedAt: '2026-01-01T00:00:00.000Z' },
      }),
    )

    const next = await service.saveEndpoints({ endpoints: [] })

    expect(next.endpoints).toEqual([])
    expect((await repo.readEndpointFile()).endpoints).toEqual([])

    const actions = await import('@/server/jobs/generation-actions')

    await expect(actions.cancelGeneration(recordId)).resolves.toBe('endpoint_removed')
  })
})

describe('token readiness', () => {
  it('loads the stored map before saving one token', async () => {
    const backend = (await import('./helpers/secrets')).memoryBackend({
      CUSTOM_ENDPOINT_TOKENS: JSON.stringify({ keep: 'keep-token' }),
    })

    secrets.__setSecretsBackendForTests(backend)

    const tokens = await import('@/server/services/endpoint-tokens')

    await tokens.applyEndpointTokens({
      changes: [{ id: 'new', token: 'new-token' }],
      removedIds: [],
    })

    expect(tokens.readTokenMap()).toEqual({ keep: 'keep-token', new: 'new-token' })
  })
})

async function applyProbeEndpoint(id: string): Promise<string> {
  const saved = await repo.applyEndpoints({
    entries: [
      {
        id,
        label: 'Studio',
        baseUrl: endpoint('Studio').baseUrl,
        enabled: true,
        pricing: { mode: 'model', usd: 0 },
        instanceId: null,
        lastHealth: null,
      },
    ],
  })

  return saved.file.endpoints[0]?.id ?? ''
}

describe('boot probe results', () => {
  it('records unreachable when the first probe fails', async () => {
    const id = await applyProbeEndpoint('99999999-9999-4999-8999-999999999991')

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed')
      }),
    )

    await healthService.probeEnabledEndpoints()

    expect(healthService.endpointPhase(id)).toBe('unreachable')
    expect((await overviewService.getEndpointOverview()).endpoints[0]?.status).toBe('unreachable')
  })

  it('records unauthorized when the probe gets 401', async () => {
    const id = await applyProbeEndpoint('99999999-9999-4999-8999-999999999992')

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(null, { status: 401 })
      }),
    )

    await healthService.probeEnabledEndpoints()

    expect(healthService.endpointPhase(id)).toBe('unauthorized')
    expect((await overviewService.getEndpointOverview()).endpoints[0]?.status).toBe('unauthorized')
  })

  it('records ok when the probe succeeds', async () => {
    const id = await applyProbeEndpoint('99999999-9999-4999-8999-999999999993')

    mockHealthyFetch()
    await healthService.probeEnabledEndpoints()

    expect(healthService.endpointPhase(id)).toBe('ok')
    expect((await overviewService.getEndpointOverview()).endpoints[0]?.status).toBe('ok')
  })

  it('records unreachable when the probe hangs past the deadline', async () => {
    const id = await applyProbeEndpoint('99999999-9999-4999-8999-999999999994')
    const hung = Promise.withResolvers<Response>()
    const started = Promise.withResolvers<void>()

    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        started.resolve()

        return hung.promise
      }),
    )

    vi.useFakeTimers()

    try {
      const pending = healthService.probeEnabledEndpoints()

      await started.promise
      await vi.advanceTimersByTimeAsync(FETCH_TIMEOUTS.meta + 2_000)
      await pending
    } finally {
      vi.useRealTimers()
    }

    expect(healthService.endpointPhase(id)).toBe('unreachable')
    expect((await overviewService.getEndpointOverview()).endpoints[0]?.status).toBe('unreachable')
  })
})

describe('running jobs', () => {
  it('counts active records per endpoint', async () => {
    const saved = await repo.applyEndpoints({
      entries: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          label: 'Studio',
          baseUrl: 'http://127.0.0.1:8188',
          enabled: true,
          pricing: { mode: 'model', usd: 0 },
          instanceId: null,
          lastHealth: null,
        },
      ],
    })

    const id = saved.file.endpoints[0]?.id ?? ''
    const recordId = '66666666-6666-4666-8666-666666666666'

    const record = storedRecord(recordId, {
      status: 'in_progress',
      preset: { id: `custom.${id}.wan`, title: 'Wan', slug: 'wan' },
    })

    const videos = path.join(ROOT, 'videos')

    await fs.mkdir(videos, { recursive: true })
    await fs.writeFile(path.join(videos, `${recordId}.json`), JSON.stringify(record))

    const future = new Date(Date.now() + testIndex * 1000 + 5000)

    await fs.utimes(videos, future, future)

    const overview = await overviewService.getEndpointOverview()

    expect(overview.endpoints[0]?.runningJobs).toBe(1)
    expect(overview.endpoints[0]?.status).toBe('checking')

    const health = await import('@/server/services/endpoint-health')

    health.setEndpointHealth({ endpointId: id, status: 'unauthorized', message: null })

    expect((await overviewService.getEndpointOverview()).endpoints[0]?.status).toBe('unauthorized')
  })

  it('splits running counts per endpoint from one records list', async () => {
    const firstId = '44444444-4444-4444-8444-444444444444'
    const secondId = '55555555-5555-4555-8555-555555555555'

    await repo.applyEndpoints({
      entries: [
        {
          id: firstId,
          label: 'First',
          baseUrl: 'http://127.0.0.1:8188',
          enabled: true,
          pricing: { mode: 'model', usd: 0 },
          instanceId: HEALTH.instance_id,
          lastHealth: null,
        },
        {
          id: secondId,
          label: 'Second',
          baseUrl: 'http://127.0.0.1:8188',
          enabled: true,
          pricing: { mode: 'model', usd: 0 },
          instanceId: HEALTH.instance_id,
          lastHealth: null,
        },
      ],
    })

    const videos = path.join(ROOT, 'videos')

    await fs.mkdir(videos, { recursive: true })

    const write = async (id: string, endpointId: string, status: JobStatus): Promise<void> => {
      const record = storedRecord(id, {
        status,
        preset: { id: `custom.${endpointId}.wan`, title: 'Wan', slug: 'wan' },
      })

      await fs.writeFile(path.join(videos, `${id}.json`), JSON.stringify(record))
    }

    await write('66666666-6666-4666-8666-666666666661', firstId, 'in_progress')
    await write('66666666-6666-4666-8666-666666666662', secondId, 'in_progress')
    await write('66666666-6666-4666-8666-666666666663', secondId, 'completed')

    const future = new Date(Date.now() + testIndex * 1000 + 5000)

    await fs.utimes(videos, future, future)

    const overview = await overviewService.getEndpointOverview()

    expect(overview.endpoints[0]?.runningJobs).toBe(1)
    expect(overview.endpoints[1]?.runningJobs).toBe(1)
  })
})

describe('health freshness', () => {
  it('shows checking for a persisted last health with no probe result', async () => {
    const stored = await repo.applyEndpoints({
      entries: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          label: 'Studio',
          baseUrl: endpoint('Studio').baseUrl,
          enabled: true,
          pricing: { mode: 'model', usd: 0 },
          instanceId: null,
          lastHealth: LAST_HEALTH,
        },
      ],
    })

    const overview = await overviewService.getEndpointOverview()
    const { hasReadyEndpoint } = await import('@/lib/api/endpoints-status')

    expect(stored.file.endpoints[0]?.lastHealth).toEqual(LAST_HEALTH)
    expect(overview.endpoints[0]?.status).toBe('checking')
    expect(hasReadyEndpoint(overview.endpoints, 'video')).toBe(false)
  })

  it('lets a newer failed test clear the stored last health on an unchanged save', async () => {
    mockHealthyFetch()
    await testService.testEndpoint({ baseUrl: endpoint('Studio').baseUrl, endpointId: null })

    const saved = await service.saveEndpoints({ endpoints: [endpoint('Studio')] })
    const id = saved.endpoints[0]?.id ?? ''

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed')
      }),
    )

    await testService.testEndpoint({ baseUrl: endpoint('Studio').baseUrl, endpointId: id })
    await testService.testEndpoint({ baseUrl: endpoint('Studio').baseUrl, endpointId: id })

    const next = await service.saveEndpoints({ endpoints: [{ ...endpoint('Studio'), id }] })
    const health = await import('@/server/services/endpoint-health')
    const file = await repo.readEndpointFile()

    expect(next.endpoints[0]?.lastHealth).toBeNull()
    expect(health.getHealth(id)?.state).toBe('unreachable')

    expect(
      file.endpoints.find((entry) => {
        return entry.id === id
      })?.lastHealth,
    ).toBeNull()
  })

  it('keeps the stored last health when the failed test is older', async () => {
    const newerHealth = { ...LAST_HEALTH, checkedAt: '2099-01-01T00:00:00.000Z' }

    const stored = await repo.applyEndpoints({
      entries: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          label: 'Studio',
          baseUrl: endpoint('Studio').baseUrl,
          enabled: true,
          pricing: { mode: 'model', usd: 0 },
          instanceId: null,
          lastHealth: newerHealth,
        },
      ],
    })

    const id = stored.file.endpoints[0]?.id ?? ''

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed')
      }),
    )

    await testService.testEndpoint({ baseUrl: endpoint('Studio').baseUrl, endpointId: id })

    const next = await service.saveEndpoints({ endpoints: [{ ...endpoint('Studio'), id }] })

    expect(next.endpoints[0]?.lastHealth).toEqual(newerHealth)
  })
})

describe('draft test cache', () => {
  it('clears cached tests after a save', async () => {
    mockHealthyFetch()
    await testService.testEndpoint({ baseUrl: endpoint('Studio').baseUrl, endpointId: null })

    await service.saveEndpoints({ endpoints: [endpoint('Studio')] })

    expect(
      testCacheService.lastTestFor({ baseUrl: endpoint('Studio').baseUrl, token: null }),
    ).toBeNull()
  })

  it('applies the last test before clearing the cache', async () => {
    mockHealthyFetch()
    await testService.testEndpoint({ baseUrl: endpoint('Studio').baseUrl, endpointId: null })

    const saved = await service.saveEndpoints({ endpoints: [endpoint('Studio')] })

    expect(saved.endpoints[0]?.lastHealth).not.toBeNull()
  })
})

describe('endpoint edits', () => {
  it('clears health and last health when the base URL changes', async () => {
    const saved = await service.saveEndpoints({ endpoints: [endpoint('Studio')] })
    const id = saved.endpoints[0]?.id ?? ''
    const health = await import('@/server/services/endpoint-health')

    mockHealthyFetch()
    await testService.testEndpoint({ baseUrl: endpoint('Studio').baseUrl, endpointId: id })

    health.setEndpointHealth({ endpointId: id, status: 'unreachable', message: null })

    expect((await overviewService.getEndpointOverview()).endpoints[0]?.status).toBe('unreachable')

    const cacheFile = repo.endpointModelsFile(id)

    await fs.mkdir(path.dirname(cacheFile), { recursive: true })
    await fs.writeFile(cacheFile, JSON.stringify({ video: [{}], image: [{}, {}] }))

    const next = await service.saveEndpoints({
      endpoints: [
        {
          ...endpoint('Studio'),
          id,
          baseUrl: 'http://127.0.0.1:9999',
          lastHealth: LAST_HEALTH,
        },
      ],
    })

    expect(next.endpoints[0]?.lastHealth).toBeNull()
    expect(next.endpoints[0]?.status).toBe('checking')
    expect(health.getHealth(id)).toBeNull()
    await expect(fs.stat(cacheFile)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('drops the server test when the token changes without a new test', async () => {
    const saved = await service.saveEndpoints({ endpoints: [endpoint('Studio')] })
    const id = saved.endpoints[0]?.id ?? ''

    mockHealthyFetch()
    await testService.testEndpoint({ baseUrl: endpoint('Studio').baseUrl, endpointId: id })

    const next = await service.saveEndpoints({
      endpoints: [{ ...endpoint('Studio', 'new-token'), id, lastHealth: LAST_HEALTH }],
    })

    expect(next.endpoints[0]?.lastHealth).toBeNull()
    expect(next.endpoints[0]?.status).toBe('checking')
  })
})

describe('fresh test on save', () => {
  it('writes tested health and drops the cache when the URL changed after a fresh test', async () => {
    const saved = await service.saveEndpoints({ endpoints: [endpoint('Studio')] })
    const id = saved.endpoints[0]?.id ?? ''
    const health = await import('@/server/services/endpoint-health')
    const cacheFile = repo.endpointModelsFile(id)

    await fs.mkdir(path.dirname(cacheFile), { recursive: true })
    await fs.writeFile(cacheFile, JSON.stringify({ video: [{}], image: [{}, {}] }))

    mockHealthyFetch()

    const tested = await testService.testEndpoint({
      baseUrl: 'http://127.0.0.1:9999',
      endpointId: id,
    })

    const next = await service.saveEndpoints({
      endpoints: [
        {
          ...endpoint('Studio'),
          id,
          baseUrl: 'http://127.0.0.1:9999',
          lastHealth: LAST_HEALTH,
        },
      ],
    })

    expect(next.endpoints[0]?.lastHealth).toEqual(tested.lastHealth)
    expect(health.getHealth(id)).toMatchObject({ state: 'ok', message: null })
    await expect(fs.stat(cacheFile)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('keeps health and cache when only enabled changed after a fresh test', async () => {
    const saved = await service.saveEndpoints({ endpoints: [endpoint('Studio')] })
    const id = saved.endpoints[0]?.id ?? ''
    const health = await import('@/server/services/endpoint-health')
    const cacheFile = repo.endpointModelsFile(id)

    await fs.mkdir(path.dirname(cacheFile), { recursive: true })
    await fs.writeFile(cacheFile, JSON.stringify({ video: [{}], image: [{}, {}] }))

    mockHealthyFetch()

    const tested = await testService.testEndpoint({
      baseUrl: endpoint('Studio').baseUrl,
      endpointId: id,
    })

    const next = await service.saveEndpoints({
      endpoints: [{ ...endpoint('Studio'), id, enabled: false, lastHealth: LAST_HEALTH }],
    })

    expect(next.endpoints[0]?.lastHealth).toEqual(tested.lastHealth)
    expect(health.getHealth(id)?.state).toBe('ok')
    await expect(fs.stat(cacheFile)).resolves.toBeDefined()
  })

  it('ignores a forged client last health for the same URL and token', async () => {
    const saved = await service.saveEndpoints({ endpoints: [endpoint('Studio')] })
    const id = saved.endpoints[0]?.id ?? ''

    mockHealthyFetch()

    const tested = await testService.testEndpoint({
      baseUrl: endpoint('Studio').baseUrl,
      endpointId: id,
    })

    const forged = { ...LAST_HEALTH, maxRunning: 8, checkedAt: '2099-01-01T00:00:00.000Z' }

    const next = await service.saveEndpoints({
      endpoints: [{ ...endpoint('Studio'), id, lastHealth: forged }],
    })

    expect(next.endpoints[0]?.lastHealth).toEqual(tested.lastHealth)
    expect(next.endpoints[0]?.lastHealth?.maxRunning).toBe(HEALTH.max_running)
  })
})

describe('fresh test keeps state', () => {
  it('keeps a fresh test when the endpoint was edited before Save', async () => {
    const saved = await service.saveEndpoints({ endpoints: [endpoint('Studio')] })
    const id = saved.endpoints[0]?.id ?? ''
    const health = await import('@/server/services/endpoint-health')

    mockHealthyFetch()

    const tested = await testService.testEndpoint({
      baseUrl: 'http://127.0.0.1:9999',
      endpointId: id,
    })

    const next = await service.saveEndpoints({
      endpoints: [
        {
          ...endpoint('Studio'),
          id,
          baseUrl: 'http://127.0.0.1:9999',
          lastHealth: LAST_HEALTH,
        },
      ],
    })

    expect(next.endpoints[0]?.lastHealth).toEqual(tested.lastHealth)
    expect(next.endpoints[0]?.status).toBe('ok')
    expect(health.getHealth(id)).not.toBeNull()
  })

  it('keeps health after a test when only the instance id changes', async () => {
    const saved = await repo.applyEndpoints({
      entries: [
        {
          id: '33333333-3333-4333-8333-333333333333',
          label: 'Studio',
          baseUrl: endpoint('Studio').baseUrl,
          enabled: true,
          pricing: { mode: 'model', usd: 0 },
          instanceId: null,
          lastHealth: LAST_HEALTH,
        },
      ],
    })

    const id = saved.file.endpoints[0]?.id ?? ''
    const health = await import('@/server/services/endpoint-health')

    health.setEndpointHealth({ endpointId: id, status: 'ok', message: null })

    const next = await service.saveEndpoints({
      endpoints: [
        {
          ...endpoint('Studio'),
          id,
          instanceId: HEALTH.instance_id,
          lastHealth: LAST_HEALTH,
        },
      ],
    })

    expect(next.endpoints[0]?.lastHealth).toEqual(LAST_HEALTH)
    expect(next.endpoints[0]?.status).toBe('ok')
    expect(health.getHealth(id)).not.toBeNull()
  })

  it('keeps a draft test for a new endpoint saved with the same URL and token', async () => {
    mockHealthyFetch()

    const tested = await testService.testEndpoint({
      baseUrl: endpoint('Studio').baseUrl,
      endpointId: null,
      token: 'draft-token',
    })

    const saved = await service.saveEndpoints({ endpoints: [endpoint('Studio', 'draft-token')] })

    expect(saved.endpoints[0]?.lastHealth).toEqual(tested.lastHealth)
    expect(saved.endpoints[0]?.status).toBe('ok')
  })

  it('drops a draft test for a new endpoint saved with a different token', async () => {
    mockHealthyFetch()

    await testService.testEndpoint({
      baseUrl: endpoint('Studio').baseUrl,
      endpointId: null,
      token: 'draft-token',
    })

    const saved = await service.saveEndpoints({ endpoints: [endpoint('Studio', 'other-token')] })

    expect(saved.endpoints[0]?.lastHealth).toBeNull()
    expect(saved.endpoints[0]?.status).toBe('checking')
  })
})

describe('endpoint test mapping', () => {
  const params = { baseUrl: 'http://127.0.0.1:8188/upai', endpointId: null }

  it('reads health and both model lists', async () => {
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input)

      if (url.endsWith('/health')) {
        return jsonResponse(HEALTH)
      }

      return jsonResponse({ data: [] })
    })

    vi.stubGlobal('fetch', fetchMock)

    const result = await testService.testEndpoint(params)

    expect(result).toMatchObject({
      ok: true,
      error: null,
      serverVersion: '0.43.0',
      videoCount: 0,
      imageCount: 0,
      authRequired: false,
      lanAllowed: true,
      instanceId: HEALTH.instance_id,
    })

    expect(result.lastHealth?.maxUploadBytes).toBe(HEALTH.max_upload_bytes)

    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:8188/upai/api/v1/health',
      expect.objectContaining({ redirect: 'error' }),
    )
  })

  it('maps 401 to a token message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(null, { status: 401 })
      }),
    )

    await expect(testService.testEndpoint(params)).resolves.toMatchObject({
      ok: false,
      error: 'Token needed or wrong',
    })
  })

  it('maps 403 to the LAN message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return new Response(null, { status: 403 })
      }),
    )

    await expect(testService.testEndpoint(params)).resolves.toMatchObject({
      ok: false,
      error:
        'This computer cannot reach ComfyUI: enable LAN access in ComfyUI Settings > Unplatform AI, or add a token',
    })
  })

  it('maps a refused connection to the start message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed')
      }),
    )

    await expect(testService.testEndpoint(params)).resolves.toMatchObject({
      ok: false,
      error: 'Start ComfyUI, then test again',
    })
  })

  it('maps a different protocol to the upai message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return jsonResponse({ protocol: 2 })
      }),
    )

    await expect(testService.testEndpoint(params)).resolves.toMatchObject({
      ok: false,
      error: 'This server does not speak upai/1',
    })
  })
})

describe('endpoint instance reset', () => {
  it('updates the saved instance id and marks the reset when a new instance answers', async () => {
    const id = '99999999-9999-4999-8999-999999999995'
    const oldInstance = '22222222-2222-4222-8222-222222222222'

    const nextHealth = {
      ...HEALTH,
      instance_id: '33333333-3333-4333-8333-333333333333',
      feature_warnings: ['running ComfyUI 0.39.2, supported 0.43.0 or newer'],
    }

    await repo.applyEndpoints({
      entries: [
        {
          id,
          label: 'Studio',
          baseUrl: endpoint('Studio').baseUrl,
          enabled: true,
          pricing: { mode: 'model', usd: 0 },
          instanceId: oldInstance,
          lastHealth: null,
        },
      ],
    })

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        return jsonResponse(nextHealth)
      }),
    )

    await healthService.probeEnabledEndpoints()

    const file = await repo.readEndpointFile()

    expect(file.endpoints[0]?.instanceId).toBe(nextHealth.instance_id)
    expect(file.endpoints[0]?.instanceReset).toBe(true)

    const overview = await overviewService.getEndpointOverview()

    expect(overview.endpoints[0]).toMatchObject({
      instanceId: nextHealth.instance_id,
      isInstanceReset: true,
      featureWarnings: nextHealth.feature_warnings,
    })
  })
})

describe('endpoint test instance reset', () => {
  it('includes feature warnings from health and reports an instance change on a saved endpoint', async () => {
    const id = '99999999-9999-4999-8999-999999999996'
    const oldInstance = '44444444-4444-4444-8444-444444444444'

    const nextHealth = {
      ...HEALTH,
      instance_id: '55555555-5555-4555-8555-555555555555',
      feature_warnings: ['running ComfyUI 0.39.2, supported 0.43.0 or newer'],
    }

    await repo.applyEndpoints({
      entries: [
        {
          id,
          label: 'Studio',
          baseUrl: 'http://127.0.0.1:8188',
          enabled: true,
          pricing: { mode: 'model', usd: 0 },
          instanceId: oldInstance,
          lastHealth: null,
        },
      ],
    })

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input)

        if (url.endsWith('/health')) {
          return jsonResponse(nextHealth)
        }

        return jsonResponse({ data: [] })
      }),
    )

    const result = await testService.testEndpoint({
      baseUrl: 'http://127.0.0.1:8188',
      endpointId: id,
    })

    expect(result.warnings).toEqual(
      expect.arrayContaining([
        'running ComfyUI 0.39.2, supported 0.43.0 or newer',
        'This ComfyUI was reinstalled or reset. Models will return after its workflows are exported again.',
      ]),
    )

    expect(result.lastHealth?.featureWarnings).toEqual(nextHealth.feature_warnings)

    const file = await repo.readEndpointFile()

    expect(file.endpoints[0]?.instanceId).toBe(nextHealth.instance_id)
    expect(file.endpoints[0]?.instanceReset).toBe(true)

    const overview = await overviewService.getEndpointOverview()

    expect(overview.endpoints[0]).toMatchObject({
      instanceId: nextHealth.instance_id,
      isInstanceReset: true,
      featureWarnings: nextHealth.feature_warnings,
    })
  })
})
