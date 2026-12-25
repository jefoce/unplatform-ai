import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { isNil, isString } from 'lodash-es'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import createJob from '../docs/protocol/upai-1/fixtures/create-job-video.json'
import health from '../docs/protocol/upai-1/fixtures/health.json'
import completedJob from '../docs/protocol/upai-1/fixtures/job-completed.json'
import modelsImage from '../docs/protocol/upai-1/fixtures/models-image.json'
import modelsVideo from '../docs/protocol/upai-1/fixtures/models-video.json'
import upload from '../docs/protocol/upai-1/fixtures/upload.json'
import { WAN_30 } from '../src/core/presets/video/wan/wan-3.0'
import type { CustomEndpoint } from '../src/core/schemas/custom-endpoint'
import type { GenerationInput } from '../src/core/schemas/generation-record'
import type { ImageGenerationInput } from '../src/core/schemas/image-record'
import type { ToolRole } from '../src/core/tools/tool-types'
import { runHealthProbe } from '../src/server/providers/custom/health'
import { createCustomImageProvider } from '../src/server/providers/custom/image'
import { toolJobPaths } from '../src/server/providers/custom/job-paths'
import { uploadMaskRefs } from '../src/server/providers/custom/mask-upload'
import { fetchCustomResultBuffer } from '../src/server/providers/custom/result'
import { createCustomVideoProvider } from '../src/server/providers/custom/video'
import { imagePreset } from './helpers/image-presets'

process.env.UPAI_SECRETS_BACKEND = 'file'

interface RecordedRequest {
  method: string
  path: string
}

const ENDPOINT: CustomEndpoint = {
  id: 'contract-endpoint',
  label: 'Contract',
  badge: 'CU1',
  baseUrl: 'http://127.0.0.1:8188',
  enabled: true,
  pricing: { mode: 'model', usd: 0 },
  instanceId: null,
  lastHealth: null,
}

const IMAGE_PRESET = imagePreset('seedream-5-0-flash')

const VIDEO_INPUT: GenerationInput = {
  presetId: WAN_30.id,
  tab: 'references',
  prompt: 'A contract test video',
  audio: false,
  duration: 5,
  aspectRatio: WAN_30.defaultAspectRatio,
  resolution: WAN_30.defaultResolution,
  quality: null,
  frames: { start: null, end: null },
  references: [],
  seed: null,
}

const IMAGE_INPUT: ImageGenerationInput = {
  presetId: IMAGE_PRESET.id,
  prompt: 'A contract test image',
  count: 1,
  aspectRatio: IMAGE_PRESET.defaultAspectRatio,
  resolution: IMAGE_PRESET.defaultResolution,
  quality: IMAGE_PRESET.defaultQuality,
  background: IMAGE_PRESET.defaultBackground,
  references: [],
  seed: null,
}

const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
const SHA256_PATTERN = /[0-9a-f]{64}/gi

function toolRoutes(role: ToolRole): string[] {
  const paths = toolJobPaths(role)

  return [
    `POST ${paths.submit}`,
    `GET ${paths.read(createJob.id)}`,
    `POST ${paths.cancel(createJob.id)}`,
    `GET ${paths.read(createJob.id)}/content`,
  ]
}

const TOOL_ROUTES = [...toolRoutes('upscale'), ...toolRoutes('smooth_motion')].map((route) => {
  return normalizePath(route)
})

const requests: RecordedRequest[] = []

function inputUrl(input: RequestInfo | URL): string {
  if (isString(input)) {
    return input
  }

  if (input instanceof URL) {
    return input.href
  }

  return input.url
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })
}

interface ExactResponse {
  body: unknown
  status?: number
}

const EXACT_RESPONSES: Record<string, ExactResponse> = {
  'GET /api/v1/health': { body: health },
  'GET /api/v1/videos/models': { body: modelsVideo },
  'GET /api/v1/images/models': { body: modelsImage },
  'POST /api/v1/videos': { body: createJob },
  'POST /api/v1/images/jobs': { body: createJob },
  'POST /api/v1/uploads': { body: upload, status: 201 },
}

function respondToJobRoute(method: string, pathname: string): Response | null {
  if (method === 'POST' && pathname.endsWith('/cancel')) {
    return new Response(null, { status: 204 })
  }

  if (method === 'GET' && pathname.endsWith('/content')) {
    return new Response(new Uint8Array([1, 2, 3]), {
      status: 200,
      headers: { 'content-type': 'image/png' },
    })
  }

  if (method === 'GET' && /^\/api\/v1\/(videos|images\/jobs)\/[^/]+$/.test(pathname)) {
    return json(completedJob)
  }

  return null
}

function respond(method: string, pathname: string): Response {
  const exact = EXACT_RESPONSES[`${method} ${pathname}`]

  if (!isNil(exact)) {
    return json(exact.body, exact.status)
  }

  if (method === 'HEAD') {
    return new Response(null, { status: 404 })
  }

  if (method === 'DELETE') {
    return new Response(null, { status: 204 })
  }

  const jobRoute = respondToJobRoute(method, pathname)

  if (!isNil(jobRoute)) {
    return jobRoute
  }

  if (method === 'GET') {
    return json({ error: { code: 'not_found', message: 'not found', details: {} } }, 404)
  }

  if (method === 'POST') {
    return json(
      { error: { code: 'method_not_allowed', message: 'Method Not Allowed', details: {} } },
      405,
    )
  }

  throw new Error(`Unexpected request: ${method} ${pathname}`)
}

function startRecording(): void {
  const mock = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(inputUrl(input))
    const method = (init?.method ?? 'GET').toUpperCase()
    const pathname = url.pathname.replace(/^\/upai/, '')

    requests.push({ method, path: `${pathname}${url.search}` })

    return respond(method, pathname)
  })

  vi.stubGlobal('fetch', mock)
}

function normalizePath(rawPath: string): string {
  const pathname = rawPath.split('?')[0] ?? rawPath

  return pathname.replaceAll(UUID_PATTERN, '{id}').replaceAll(SHA256_PATTERN, '{sha256}')
}

function specRoutes(): Set<string> {
  const spec = readFileSync(new URL('../docs/protocol/upai-1/spec.md', import.meta.url), 'utf8')
  const start = spec.indexOf('## 7. Routes')
  const end = spec.indexOf('## 8. Health', start)

  if (start < 0 || end < 0) {
    throw new Error('Could not find the UPAI/1 routes section')
  }

  const routes = new Set<string>()

  for (const line of spec.slice(start, end).split('\n')) {
    const match = /^\|\s*([A-Z]+)\s*\|\s*`([^`]+)`/.exec(line)
    const method = match?.[1]
    const routePath = match?.[2]

    if (isNil(method) || isNil(routePath)) {
      continue
    }

    routes.add(`${method} ${normalizePath(routePath)}`)
  }

  return routes
}

async function collectRoutes(): Promise<void> {
  startRecording()

  await runHealthProbe(ENDPOINT)

  const job = { jobId: createJob.id, submittedAt: new Date().toISOString() }
  const video = createCustomVideoProvider(ENDPOINT)

  await video.listModels()
  await video.submit({ preset: WAN_30, input: VIDEO_INPUT, media: {} })
  await video.getJob(job)

  if (isNil(video.cancel) || isNil(video.deleteResult)) {
    throw new Error('Custom video provider cannot cancel or delete')
  }

  await video.cancel(job)
  await video.deleteResult(job)
  await video.fetchContent({ job, index: 0, fallback: null })

  const image = createCustomImageProvider(ENDPOINT)

  await image.listModels()
  await image.generate({ preset: IMAGE_PRESET, input: IMAGE_INPUT, references: [] })

  if (isNil(image.cancel) || isNil(image.deleteResult)) {
    throw new Error('Custom image provider cannot cancel or delete')
  }

  await image.cancel(job)
  await image.deleteResult(job)

  await uploadMaskRefs({
    endpoint: ENDPOINT,
    masks: [{ index: 1, bytes: Buffer.from([1, 2, 3]), prompt: null, refIndex: null }],
    signal: new AbortController().signal,
  })

  await fetchCustomResultBuffer({
    kind: 'video',
    endpoint: ENDPOINT,
    url: `${ENDPOINT.baseUrl}/upai${toolJobPaths('upscale').read(createJob.id)}/content?index=0`,
  })
}

beforeAll(() => {
  const root = process.env.STORAGE_ROOT

  if (isNil(root)) {
    throw new Error('STORAGE_ROOT is not set')
  }

  const dir = path.join(root, 'data')

  mkdirSync(dir, { recursive: true })

  writeFileSync(
    path.join(dir, 'endpoints.json'),
    JSON.stringify({ endpoints: [ENDPOINT], badgeCounter: 1 }),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('UPAI/1 route contract', () => {
  it('keeps every route the app builds in the section 7 table', async () => {
    await collectRoutes()

    const table = specRoutes()

    const built = [
      ...TOOL_ROUTES,
      ...requests.map((request) => {
        return `${request.method} ${normalizePath(request.path)}`
      }),
    ]

    for (const route of built) {
      expect(table.has(route), `${route} is not in docs/protocol/upai-1/spec.md section 7`).toBe(
        true,
      )
    }
  })

  it('answers method_not_allowed for a POST the pack has no route for', async () => {
    const response = respond('POST', '/api/v1/tools/jobs')

    expect(response.status).toBe(405)
    expect(await response.json()).toMatchObject({ error: { code: 'method_not_allowed' } })
  })
})
