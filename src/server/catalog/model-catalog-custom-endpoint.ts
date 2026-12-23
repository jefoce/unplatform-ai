import 'server-only'

import { isNil } from 'lodash-es'

import type { CatalogEndpointNotice } from '@/core/catalog'
import { CUSTOM_CHECK_TIMEOUT_MS, MODEL_CATALOG_TTL_MS } from '@/core/constants'
import { CUSTOM_EMPTY_MODELS_MESSAGE } from '@/core/providers/custom-messages'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import { generationModels } from '@/core/tools/generation-models'

import { endpointPhase, recordHealthFromError, recordHealthOk } from '../health/endpoint-health'
import { requestHeaders, requestJson } from '../providers/custom/http'
import { clearEndpointInstanceReset } from '../repos/endpoints'
import { countActiveJobs } from './endpoint-active-jobs'
import {
  isEndpointUnreachable,
  markEndpointReachable,
  markEndpointUnreachable,
  readEndpointModels,
  writeEndpointModels,
} from './endpoint-model-cache'
import { type EndpointModelCache, servesNoModels } from './endpoint-model-file'
import { type ParsedEndpointModels, parseEndpointModels } from './endpoint-models'
import { catalogFromModels, type KindCatalog } from './model-catalog-custom-entries'

/**
 * Maps one endpoint's cached model lists into catalog entries and presets.
 */
export async function loadEndpointCatalog(
  endpoint: CustomEndpoint,
  isForce: boolean,
): Promise<KindCatalog> {
  const cache = await endpointModels(endpoint, isForce)

  if (isNil(cache)) {
    return { entries: [], presets: [], endpointNotices: [] }
  }

  const isUnreachable = isEndpointUnreachable(endpoint.id)

  const catalog = catalogFromModels({
    endpoint,
    video: cache.video,
    image: cache.image,
    isUnreachable,
    cache,
  })

  if (!isUnreachable && endpointPhase(endpoint.id) === 'ok' && servesNoModels(cache)) {
    return { ...catalog, endpointNotices: [emptyEndpointNotice(endpoint)] }
  }

  return catalog
}

export function emptyEndpointNotice(endpoint: CustomEndpoint): CatalogEndpointNotice {
  return {
    endpointId: endpoint.id,
    badge: endpoint.badge ?? null,
    message: CUSTOM_EMPTY_MODELS_MESSAGE,
  }
}

interface PersistModelListsParams {
  endpoint: CustomEndpoint
  video: ParsedEndpointModels
  image: ParsedEndpointModels
  cached: EndpointModelCache | null
}

async function persistModelLists(params: PersistModelListsParams): Promise<void> {
  const { endpoint, video, image, cached } = params
  const videoCount = generationModels(video.models).length
  const imageCount = generationModels(image.models).length

  if (videoCount === 0 && imageCount === 0) {
    logEmptyModels({
      endpoint,
      hadVideo: cached?.servedVideo ?? 0,
      hadImage: cached?.servedImage ?? 0,
    })
  }

  await writeEndpointModels({
    endpointId: endpoint.id,
    kind: 'video',
    models: video.models,
    skipped: video.skipped,
  })

  await writeEndpointModels({
    endpointId: endpoint.id,
    kind: 'image',
    models: image.models,
    skipped: image.skipped,
  })

  markEndpointReachable(endpoint.id)
  recordHealthOk(endpoint.id)

  if (videoCount > 0 || imageCount > 0) {
    await clearEndpointInstanceReset(endpoint.id)
  }
}

/**
 * Refreshes a reached endpoint on a stale cache, and keeps the last good list on failure.
 */
async function endpointModels(
  endpoint: CustomEndpoint,
  isForce: boolean,
): Promise<EndpointModelCache | null> {
  const cached = await readEndpointModels(endpoint.id)

  if (!isForce && isFreshCache(cached)) {
    return cached
  }

  try {
    const [video, image] = await Promise.all([
      fetchModelList(endpoint, '/api/v1/videos/models'),
      fetchModelList(endpoint, '/api/v1/images/models'),
    ])

    await persistModelLists({ endpoint, video, image, cached })

    return await readEndpointModels(endpoint.id)
  } catch (error) {
    const isOffline = recordHealthFromError({
      endpointId: endpoint.id,
      error,
      source: 'catalog',
      isJobRunning: (await countActiveJobs(endpoint.id)) > 0,
    })

    if (isOffline) {
      markEndpointUnreachable(endpoint.id)
    }

    return cached
  }
}

function isFreshCache(cache: EndpointModelCache | null): boolean {
  if (isNil(cache)) {
    return false
  }

  return Date.now() - Date.parse(cache.fetchedAt) < MODEL_CATALOG_TTL_MS
}

async function fetchModelList(
  endpoint: CustomEndpoint,
  path: string,
): Promise<ParsedEndpointModels> {
  const payload = await requestJson({
    endpoint,
    path,
    init: { headers: requestHeaders(false), cache: 'no-store' },
    timeoutMs: CUSTOM_CHECK_TIMEOUT_MS,
  })

  return parseEndpointModels(payload, path)
}

interface LogEmptyModelsParams {
  endpoint: CustomEndpoint
  hadVideo: number
  hadImage: number
}

function logEmptyModels(params: LogEmptyModelsParams): void {
  const { endpoint, hadVideo, hadImage } = params

  if (hadVideo === 0 && hadImage === 0) {
    return
  }

  console.warn(
    `[endpoint-models] ${endpoint.id} served 0 image and 0 video models (had ${hadImage} and ${hadVideo})`,
  )
}
