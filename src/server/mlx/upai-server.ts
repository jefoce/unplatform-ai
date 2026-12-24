import 'server-only'

import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

import { isNil } from 'lodash-es'

import { MLX_ENGINE_RELEASE } from '@/core/mlx/engine-release'
import { isRunnableBase } from '@/core/mlx/model-options'
import { lorasFor, upaiModelOf } from '@/core/mlx/upai-model'
import type { UpaiJobKind } from '@/core/protocol/upai'

import { globalState } from '../global-state'
import { sizeOrNull } from '../models/store'
import { listInstalledModels } from './installed-models'
import { mlxJobFile } from './job-files'
import {
  cancelMlxJob,
  deleteMlxJob,
  findMlxJob,
  isMlxJobFinal,
  JOB_ROUTES,
  type MlxJob,
  releaseMlxJob,
  upaiJobOf,
} from './jobs'
import { mlxSystemEndpoint } from './system-endpoint'
import { createImageJob, createVideoJob } from './upai-create'
import { API, invalid, RouteError, sendError, sendJson } from './upai-http'
import { MAX_UPLOAD_BYTES, saveUpload, sendUploadState } from './upai-uploads'

const JOB_PATH = /^\/(images\/jobs|videos)\/([0-9a-f-]{36})(\/content|\/cancel)?$/
const UPLOAD_PATH = /^\/uploads\/([0-9a-f]{64})$/

const CONTENT_TYPES = {
  image: 'image/png',
  video: 'video/mp4',
} satisfies Record<UpaiJobKind, string>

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

  mlxSystemEndpoint.token = randomBytes(32).toString('hex')

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })

  slot.server = server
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
    await sendModels('image', response)
  },
  'GET /videos/models': async (_request, response) => {
    await sendModels('video', response)
  },
  'GET /tools/models': sendNoModels,
  'POST /images/jobs': createImageJob,
  'POST /videos': createVideoJob,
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
    server_version: MLX_ENGINE_RELEASE.version,
    implementation: 'unplatform-ai-mlx',
    implementation_version: MLX_ENGINE_RELEASE.version,
    auth_required: true,
    lan_allowed: false,
    max_upload_bytes: MAX_UPLOAD_BYTES,
    upload_quota_bytes: 0,
    instance_id: slot.instanceId,
    max_running: 1,
    result_delete: true,
  }
}

async function sendModels(kind: UpaiJobKind, response: ServerResponse): Promise<void> {
  const models = await listInstalledModels()

  const data = models
    .filter((model) => {
      const isReady = !isNil(model.installedAt) && isNil(model.lora)

      return isReady && model.kind === kind && isRunnableBase(model.base)
    })
    .map((model) => {
      return upaiModelOf(model, lorasFor(model, models))
    })

  sendJson({ response, status: 200, data: { data } })
}

interface JobRouteParams {
  request: IncomingMessage
  response: ServerResponse
  path: string
  origin: string
}

async function jobRoute(params: JobRouteParams): Promise<void> {
  const { request, response, path, origin } = params
  const [, route = '', id = '', action = ''] = JOB_PATH.exec(path) ?? []
  const job = findMlxJob(id)

  if (isNil(job) || JOB_ROUTES[job.kind] !== route) {
    throw new RouteError({
      status: 404,
      code: 'job_not_found',
      message: 'Job not found',
    })
  }

  await runJobCall({ job, response, origin, call: `${request.method ?? 'GET'} ${action}` })
}

interface JobCallParams {
  job: MlxJob
  response: ServerResponse
  origin: string
  call: string
}

async function runJobCall(params: JobCallParams): Promise<void> {
  const { job, response, origin, call } = params

  if (call === 'GET /content') {
    await sendContent(job, response)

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

async function sendContent(job: MlxJob, response: ServerResponse): Promise<void> {
  const file = mlxJobFile(job)
  const size = await sizeOrNull(file)

  if (isNil(size) || job.status !== 'completed') {
    throw invalid('The job has no result')
  }

  response.writeHead(200, { 'content-type': CONTENT_TYPES[job.kind], 'content-length': size })
  createReadStream(file).pipe(response)

  // Not on a broken transfer, which ends without this event.
  response.once('finish', () => {
    releaseMlxJob(job)
  })
}
