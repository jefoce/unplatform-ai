/* eslint-disable max-lines -- one upai/1 adapter per kind */
import 'server-only'

import { isNil } from 'lodash-es'

import {
  CUSTOM_IMAGE_MAX_WAIT_MS,
  FETCH_TIMEOUTS,
  IMAGE_COUNT_MAX,
  IMAGE_OUTPUT_MAX_BYTES,
} from '@/core/constants'
import { isNonEmptyString } from '@/core/guards'
import type { PixelSize } from '@/core/media/geometry'
import type { ImagePreset } from '@/core/presets/image/types'
import {
  UpaiCreatedJobSchema,
  type UpaiJob,
  UpaiJobSchema,
  type UpaiJobStatus,
  type UpaiModel,
  UpaiModelListSchema,
} from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import { generationModels } from '@/core/tools/generation-models'
import { TERMINAL_STATUSES, type TestResult } from '@/core/types'

import { BodyTooLargeError, readCappedBody } from '../../media/read-capped-body'
import { maskWireFromPngs } from '../../tools/mask/upload'
import { resolveUploadSource, type UploadSourceImage } from '../../tools/source'
import type {
  EndpointSignal,
  ImageGenerateParams,
  ImageProvider,
  ImageResult,
  ImageResultItem,
  JobRef,
  ProviderImageModel,
  ProviderImageModelList,
} from '../types'
import { buildImageBody } from './body'
import { getEndpointSync } from './endpoint-source'
import {
  endpointRemovedError,
  errorDetail,
  jobFailureError,
  protocolError,
  timeoutError,
} from './errors'
import { testCustomEndpoint } from './health'
import {
  customRequest,
  deleteCustomJob,
  providerErrorFromResponse,
  requestHeaders,
  requestJson,
} from './http'
import { trackCustomImageJob, untrackCustomImageJob } from './image-jobs'
import { cancelRemoteJobQuietly, pollRemoteJob } from './job-client'
import { resolveCustomRunPrice } from './pricing'

const IMAGE_POLL_INTERVAL_MS = 1000

interface ImageJobParams {
  endpoint: CustomEndpoint
  jobId: string
}

interface ImageItemsParams {
  endpoint: CustomEndpoint
  job: UpaiJob
  count: number
}

function isFinalStatus(status: UpaiJobStatus): boolean {
  return TERMINAL_STATUSES.some((value) => {
    return value === status
  })
}

export const IMAGE_JOBS_PATH = '/api/v1/images/jobs'

export function imageJobPath(jobId: string, suffix = ''): string {
  return `${IMAGE_JOBS_PATH}/${encodeURIComponent(jobId)}${suffix}`
}

function jobPath(params: ImageJobParams, suffix = ''): string {
  return imageJobPath(params.jobId, suffix)
}

function imageModelOf(model: UpaiModel): ProviderImageModel {
  return {
    modelId: model.id,
    resolutions: model.capabilities.resolutions,
    aspectRatios: model.capabilities.aspect_ratios,
    qualities: null,
    backgrounds: null,
    maxN: model.capabilities.count?.max ?? null,
    referenceMax: model.capabilities.references.image.max,
    hasSeed: model.capabilities.seed,
  }
}

async function readImageJob(params: ImageJobParams): Promise<UpaiJob> {
  const payload = await requestJson({
    endpoint: params.endpoint,
    path: jobPath(params),
    init: { headers: requestHeaders(false), cache: 'no-store' },
    timeoutMs: FETCH_TIMEOUTS.poll,
  })

  const parsed = UpaiJobSchema.safeParse(payload)

  if (!parsed.success) {
    throw protocolError('Invalid image job response')
  }

  return parsed.data
}

function cancelImageJobQuietly(params: ImageJobParams): Promise<void> {
  return cancelRemoteJobQuietly({ endpoint: params.endpoint, path: jobPath(params, '/cancel') })
}

async function waitForJob(params: ImageJobParams): Promise<UpaiJob> {
  return pollRemoteJob({
    read: () => {
      return readImageJob(params)
    },
    isDone: (job) => {
      return isFinalStatus(job.status)
    },
    deadline: Date.now() + CUSTOM_IMAGE_MAX_WAIT_MS,
    intervalMs: IMAGE_POLL_INTERVAL_MS,
    beforeRead: () => {
      if (isNil(getEndpointSync(params.endpoint.id))) {
        throw endpointRemovedError()
      }
    },
    onOk: () => {},
    onError: () => {},
    onFatal: () => {
      return cancelImageJobQuietly(params)
    },
    onTimeout: async () => {
      await cancelImageJobQuietly(params)

      throw timeoutError()
    },
  })
}

function mediaTypeOf(res: Response): string {
  const raw = res.headers.get('content-type')

  if (isNil(raw)) {
    return 'image/png'
  }

  const [type] = raw.split(';')

  if (!isNonEmptyString(type)) {
    return 'image/png'
  }

  return type.trim()
}

async function fetchItem(params: ImageItemsParams, index: number): Promise<ImageResultItem> {
  try {
    const res = await customRequest({
      endpoint: params.endpoint,
      path: jobPath({ endpoint: params.endpoint, jobId: params.job.id }, `/content?index=${index}`),
      init: { headers: requestHeaders(false), cache: 'no-store' },
      timeoutMs: FETCH_TIMEOUTS.content,
    })

    if (!res.ok) {
      throw await providerErrorFromResponse(res)
    }

    const declared = res.headers.get('content-length')

    if (!isNil(declared) && Number(declared) > IMAGE_OUTPUT_MAX_BYTES) {
      await res.body?.cancel()

      throw new BodyTooLargeError()
    }

    const bytes = await readCappedBody(res, IMAGE_OUTPUT_MAX_BYTES)

    return { b64: bytes.toString('base64'), mediaType: mediaTypeOf(res) }
  } catch (error) {
    if (error instanceof BodyTooLargeError) {
      return { error: 'upai:too_large: Image response is larger than the limit' }
    }

    return { error: errorDetail(error) }
  }
}

async function imageItems(params: ImageItemsParams): Promise<ImageResultItem[]> {
  const indexes = Array.from({ length: params.count }, (_, index) => {
    return index
  })

  return Promise.all(
    indexes.map((index) => {
      return fetchItem(params, index)
    }),
  )
}

async function generate(
  endpoint: CustomEndpoint,
  params: ImageGenerateParams,
): Promise<ImageResult> {
  const maskPrimaryId = params.input.maskPrimaryImageId ?? null
  const maskPngs = params.masks ?? []
  let maskSource: UploadSourceImage | null = null

  if (maskPngs.length > 0 && !isNil(maskPrimaryId)) {
    maskSource = await resolveUploadSource(maskPrimaryId)
  }

  let maskSize: PixelSize | null = null

  if (!isNil(maskSource)) {
    maskSize = { width: maskSource.width, height: maskSource.height }
  }

  const masks = await maskWireFromPngs({
    endpoint,
    masks: maskPngs,
    size: maskSize,
    signal: new AbortController().signal,
  })

  const payload = await requestJson({
    endpoint,
    path: IMAGE_JOBS_PATH,
    init: {
      method: 'POST',
      headers: requestHeaders(true),
      body: JSON.stringify(buildImageBody(params, masks)),
    },
    timeoutMs: FETCH_TIMEOUTS.submit,
  })

  const parsed = UpaiCreatedJobSchema.safeParse(payload)

  if (!parsed.success) {
    throw protocolError('Invalid image submit response')
  }

  const jobId = parsed.data.id

  const cancel = () => {
    return cancelImageJobQuietly({ endpoint, jobId })
  }

  trackCustomImageJob(jobId, cancel)

  try {
    const job = await waitForJob({ endpoint, jobId })

    if (job.status !== 'completed') {
      throw jobFailureError(job)
    }

    let count = Math.min(params.input.count, IMAGE_COUNT_MAX)

    if (!isNil(job.urls)) {
      count = Math.min(job.urls.length, count)
    }

    const items = await imageItems({ endpoint, job, count })
    let costUsd = job.usage.cost

    if (costUsd === 0) {
      costUsd = runPriceOrZero(endpoint, params.preset)
    }

    return { items, costUsd, job: { jobId, submittedAt: new Date().toISOString() } }
  } finally {
    untrackCustomImageJob(jobId)
  }
}

/**
 * Run price for a custom image, zero when the model has no price.
 */
function runPriceOrZero(endpoint: CustomEndpoint, preset: ImagePreset): number {
  const price = resolveCustomRunPrice({ endpoint, preset, duration: 1 })

  return price ?? 0
}

async function listModels(endpoint: CustomEndpoint): Promise<ProviderImageModelList> {
  const payload = await requestJson({
    endpoint,
    path: '/api/v1/images/models',
    init: { headers: requestHeaders(false), cache: 'no-store' },
    timeoutMs: FETCH_TIMEOUTS.meta,
  })

  const parsed = UpaiModelListSchema.safeParse(payload)

  if (!parsed.success) {
    throw protocolError('Invalid image model list response')
  }

  return { models: generationModels(parsed.data.data).map(imageModelOf), isFresh: true }
}

function listEndpoints(): Promise<EndpointSignal> {
  return Promise.resolve({ state: 'present', reason: null })
}

function testConnection(endpoint: CustomEndpoint): Promise<TestResult> {
  return testCustomEndpoint(endpoint)
}

/** Async image jobs with polling, never the synchronous `/images` route. */
export function createCustomImageProvider(endpoint: CustomEndpoint): ImageProvider {
  return {
    id: 'custom',
    isConfigured: () => {
      return true
    },
    generate: (params) => {
      return generate(endpoint, params)
    },
    cancel: (job: JobRef) => {
      return cancelImageJobQuietly({ endpoint, jobId: job.jobId })
    },
    deleteResult: (job: JobRef) => {
      return deleteCustomJob({ endpoint, path: jobPath({ endpoint, jobId: job.jobId }) })
    },
    listModels: () => {
      return listModels(endpoint)
    },
    listEndpoints,
    testConnection: () => {
      return testConnection(endpoint)
    },
  }
}
