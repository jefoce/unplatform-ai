import { isNil, omit } from 'lodash-es'
import { vi } from 'vitest'

import {
  type CatalogSnapshot,
  type ImageEndpointsFile,
  loadCatalogSnapshot,
  loadImageEndpoints,
  type VideoCatalogModel,
} from './catalog-snapshot'

export const FLUX_VIDEO_MODEL = 'black-forest-labs/flux-3-1-video'
export const WAN_VIDEO_MODEL = 'alibaba/wan-3.0'
export const MISSING_LINE_VIDEO_MODEL = 'test/flux-missing-720p'
export const OFFLINE_VIDEO_MODEL = 'test/offline-video'
export const FLUX_IMAGE_MODEL = 'black-forest-labs/flux-3-1-image'
export const MISSING_LINE_IMAGE_MODEL = 'test/flux-missing-2k'
export const OFFLINE_IMAGE_MODEL = 'test/offline-image'

const VIDEO_LIST_URL = 'https://openrouter.ai/api/v1/videos/models'
const IMAGE_LIST_URL = 'https://openrouter.ai/api/v1/images/models'
const VIDEO_ENDPOINT_PREFIX = 'https://openrouter.ai/api/v1/models/'
const IMAGE_ENDPOINT_PREFIX = 'https://openrouter.ai/api/v1/images/models/'
const ENDPOINT_SUFFIX = '/endpoints'

const DISCOUNTS: Readonly<Record<string, number>> = {
  [FLUX_VIDEO_MODEL]: 0.5,
  [WAN_VIDEO_MODEL]: 0.4,
}

const snapshot: CatalogSnapshot = loadCatalogSnapshot()

function snapshotVideo(modelId: string): VideoCatalogModel {
  const model = snapshot.videoById.get(modelId)

  if (isNil(model)) {
    throw new Error(`Missing snapshot video model ${modelId}`)
  }

  return model
}

function missingLineVideoModel(): VideoCatalogModel {
  const base = snapshotVideo(FLUX_VIDEO_MODEL)

  return {
    ...base,
    id: MISSING_LINE_VIDEO_MODEL,
    pricing_skus: omit(base.pricing_skus ?? {}, [
      'cents_per_second_output_high_720p',
      'cents_per_second_reference_high_720p',
    ]),
  }
}

const videoModels: readonly VideoCatalogModel[] = [...snapshot.videos, missingLineVideoModel()]

function snapshotImageEndpoints(modelId: string): ImageEndpointsFile {
  const baseId = modelId === MISSING_LINE_IMAGE_MODEL ? FLUX_IMAGE_MODEL : modelId
  const file = loadImageEndpoints(snapshot.dir, baseId)

  if (isNil(file)) {
    throw new Error(`Missing snapshot image endpoints ${baseId}`)
  }

  if (modelId !== MISSING_LINE_IMAGE_MODEL) {
    return file
  }

  return {
    ...file,
    id: modelId,
    endpoints: file.endpoints.map((endpoint) => {
      return {
        ...endpoint,
        pricing: endpoint.pricing.filter((line) => {
          return !(line.billable === 'output_image' && line.variant === 'high_2k')
        }),
      }
    }),
  }
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'content-type': 'application/json' },
  })
}

function statusResponse(status: number): Response {
  return new Response('unavailable', { status })
}

function fetchUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input
  }

  if (input instanceof URL) {
    return input.href
  }

  return input.url
}

function videoDiscountResponse(url: string): Response {
  const modelId = url.slice(VIDEO_ENDPOINT_PREFIX.length, -ENDPOINT_SUFFIX.length)
  const discount = DISCOUNTS[modelId] ?? 0

  return jsonResponse({ data: { endpoints: [{ pricing: { discount } }] } })
}

function imageEndpointsResponse(modelId: string): Response {
  if (modelId === OFFLINE_IMAGE_MODEL) {
    return statusResponse(500)
  }

  if (modelId === MISSING_LINE_IMAGE_MODEL || snapshot.imageById.has(modelId)) {
    const file = snapshotImageEndpoints(modelId)

    return jsonResponse({ data: { endpoints: file.endpoints } })
  }

  return statusResponse(404)
}

/**
 * Serves the newest catalog snapshot to the live pricing loaders.
 */
export function stubSnapshotFetch(): void {
  vi.stubGlobal('fetch', async (input: RequestInfo | URL): Promise<Response> => {
    const url = fetchUrl(input)

    if (url === VIDEO_LIST_URL) {
      return jsonResponse({ data: videoModels })
    }

    if (url === IMAGE_LIST_URL) {
      return jsonResponse({ data: snapshot.images })
    }

    if (url.startsWith(IMAGE_ENDPOINT_PREFIX) && url.endsWith(ENDPOINT_SUFFIX)) {
      const modelId = url.slice(IMAGE_ENDPOINT_PREFIX.length, -ENDPOINT_SUFFIX.length)

      return imageEndpointsResponse(modelId)
    }

    if (url.startsWith(VIDEO_ENDPOINT_PREFIX) && url.endsWith(ENDPOINT_SUFFIX)) {
      return videoDiscountResponse(url)
    }

    return statusResponse(404)
  })
}
