import 'server-only'

import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

import { isNil } from 'lodash-es'
import { z } from 'zod'

import { SEED_MAX } from '@/core/constants'
import { modelOptionsOf } from '@/core/mlx/model-options'
import { mlxImageSize, upaiModelOf } from '@/core/mlx/upai-model'

import { globalState } from '../global-state'
import { sizeOrNull } from '../models/store'
import { listInstalledModels, requireInstalledModel } from './installed-models'
import {
  cancelMlxJob,
  createMlxJob,
  deleteMlxJob,
  findMlxJob,
  isMlxJobFinal,
  type MlxJob,
  mlxJobFile,
  upaiJobOf,
} from './jobs'
import { mlxSystemEndpoint } from './system-endpoint'
import { invalid, parseJson, readBody, RouteError, sendError, sendJson } from './upai-http'
import { MAX_UPLOAD_BYTES, referenceFile, saveUpload, sendUploadState } from './upai-uploads'

const API = '/upai/api/v1'

/** Inline references arrive as data URLs, so the JSON body can be large. */
const MAX_BODY_BYTES = 256 * 1024 * 1024

const JOB_PATH = /^\/images\/jobs\/([0-9a-f-]{36})(\/content|\/cancel)?$/
const UPLOAD_PATH = /^\/uploads\/([0-9a-f]{64})$/

const ImageUrlSchema = z.object({ url: z.string().min(1) })

const ReferenceSchema = z.object({ type: z.literal('image_url'), image_url: ImageUrlSchema })

const ImageJobBodySchema = z.object({
  model: z.string().min(1),
  prompt: z.string().trim().min(1).max(4000),
  n: z.literal(1).optional(),
  resolution: z.string().default('1K'),
  aspect_ratio: z.string().default('1:1'),
  seed: z.number().int().min(0).max(SEED_MAX).nullish(),
  input_references: z.array(ReferenceSchema).default([]),
})

interface ServerSlot {
  server: Server | null
  instanceId: string
}

const slot = globalState<ServerSlot>('mlxUpaiServer', () => {
  return { server: null, instanceId: randomUUID() }
})

/** Listens on a free loopback port with a token only this process knows. */
export async function startMlxServer(): Promise<void> {
  if (!isNil(slot.server)) {
    return
  }

  const server = createServer((request, response) => {
    void handle(request, response)
  })

  slot.server = server
  mlxSystemEndpoint.token = randomBytes(32).toString('hex')

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  mlxSystemEndpoint.port = (server.address() as AddressInfo).port
}

async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
  try {
    assertToken(request)
    await route(request, response)
  } catch (error) {
    if (error instanceof RouteError) {
      sendError(response, error)

      return
    }

    console.error('[mlx] request failed', error)

    sendError(
      response,
      new RouteError({ status: 500, code: 'internal', message: 'The MLX engine failed' }),
    )
  }
}

function assertToken(request: IncomingMessage): void {
  const expected = createHash('sha256').update(`Bearer ${mlxSystemEndpoint.token}`).digest()

  const given = createHash('sha256')
    .update(request.headers.authorization ?? '')
    .digest()

  // A page in a browser sends an origin. Only this server calls, and it sends none.
  if (!timingSafeEqual(expected, given) || !isNil(request.headers.origin)) {
    throw new RouteError({ status: 401, code: 'unauthorized', message: 'invalid bearer token' })
  }
}

type RouteHandler = (request: IncomingMessage, response: ServerResponse) => Promise<void> | void

const ROUTES: Readonly<Partial<Record<string, RouteHandler>>> = {
  'GET /health': (_request, response) => {
    sendJson({ response, status: 200, data: health() })
  },
  'GET /images/models': async (_request, response) => {
    sendJson({ response, status: 200, data: { data: await readyModels() } })
  },
  'GET /videos/models': sendNoModels,
  'GET /tools/models': sendNoModels,
  'POST /images/jobs': createJob,
  'POST /uploads': saveUpload,
}

async function route(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? '127.0.0.1'}`)
  const path = url.pathname.replace(API, '')
  const handler = ROUTES[`${request.method ?? 'GET'} ${path}`]
  const uploadId = UPLOAD_PATH.exec(path)?.[1]

  if (!isNil(handler)) {
    await handler(request, response)
  } else if (request.method === 'HEAD' && !isNil(uploadId)) {
    await sendUploadState(uploadId, response)
  } else {
    await jobRoute({ request, response, path, origin: url.origin })
  }
}

function sendNoModels(_request: IncomingMessage, response: ServerResponse): void {
  sendJson({ response, status: 200, data: { data: [] } })
}

function health(): unknown {
  return {
    protocol: 1,
    server: 'mlx',
    server_version: '0.1.0',
    implementation: 'unplatform-ai-mlx',
    implementation_version: '0.1.0',
    auth_required: true,
    lan_allowed: false,
    max_upload_bytes: MAX_UPLOAD_BYTES,
    upload_quota_bytes: 0,
    instance_id: slot.instanceId,
    max_running: 1,
    result_delete: true,
  }
}

async function readyModels(): Promise<unknown[]> {
  const models = await listInstalledModels()

  return models
    .filter((model) => {
      return !isNil(model.installedAt) && !isNil(modelOptionsOf(model.base))
    })
    .map(upaiModelOf)
}

async function createJob(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const text = (await readBody(request, MAX_BODY_BYTES)).toString('utf8')
  const body = ImageJobBodySchema.safeParse(parseJson(text))

  if (!body.success) {
    throw invalid(body.error.issues[0]?.message ?? 'Invalid request')
  }

  const { data } = body

  const model = await requireInstalledModel(data.model).catch(() => {
    throw new RouteError({
      status: 404,
      code: 'model_not_found',
      message: 'The model is not installed',
    })
  })

  const size = mlxImageSize(data.resolution, data.aspect_ratio)

  if (isNil(size)) {
    throw invalid('Size is not supported')
  }

  assertReferenceCount(model.base, data.input_references.length)

  const images = await Promise.all(
    data.input_references.map((reference) => {
      return referenceFile(reference.image_url.url)
    }),
  )

  const job = createMlxJob({
    model: model.id,
    prompt: data.prompt,
    ...size,
    seed: data.seed ?? null,
    images,
  })

  const created = {
    id: job.id,
    status: 'pending',
    polling_url: `${API}/images/jobs/${job.id}`,
  }

  sendJson({ response, status: 202, data: created })
}

function assertReferenceCount(base: string, count: number): void {
  const options = modelOptionsOf(base)

  if (isNil(options) || count > options.referenceMax) {
    throw invalid('Too many reference images')
  }

  if (options.needsReference && count === 0) {
    throw invalid('This model needs a reference image')
  }
}

interface JobRouteParams {
  request: IncomingMessage
  response: ServerResponse
  path: string
  origin: string
}

async function jobRoute(params: JobRouteParams): Promise<void> {
  const { request, response, path, origin } = params
  const [, id = '', action = ''] = JOB_PATH.exec(path) ?? []
  const job = findMlxJob(id)

  if (isNil(job)) {
    throw new RouteError({ status: 404, code: 'job_not_found', message: 'Job not found' })
  }

  const call = `${request.method ?? 'GET'} ${action}`

  if (call === 'GET /content') {
    await sendContent(job.id, response)

    return
  }

  if (call === 'DELETE ') {
    await deleteJob(job, response)

    return
  }

  if (call === 'POST /cancel') {
    cancelMlxJob(job)
  }

  sendJson({ response, status: 200, data: upaiJobOf(job, origin) })
}

async function deleteJob(job: MlxJob, response: ServerResponse): Promise<void> {
  if (!isMlxJobFinal(job)) {
    throw new RouteError({ status: 409, code: 'invalid_request', message: 'The job still runs' })
  }

  await deleteMlxJob(job)
  response.writeHead(204).end()
}

async function sendContent(id: string, response: ServerResponse): Promise<void> {
  const file = mlxJobFile(id)
  const size = await sizeOrNull(file)

  if (isNil(size) || findMlxJob(id)?.status !== 'completed') {
    throw invalid('The job has no result')
  }

  response.writeHead(200, { 'content-type': 'image/png', 'content-length': size })
  createReadStream(file).pipe(response)
}
