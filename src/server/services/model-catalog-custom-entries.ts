import 'server-only'

import { isNil, reject } from 'lodash-es'

import {
  CATALOG_CHECKING_REASON,
  CATALOG_MISSING_REASON,
  CATALOG_UNREACHABLE_REASON,
  type CatalogEntry,
  type CatalogEntrySource,
  type ModelAvailability,
  type ModelStatus,
} from '@/core/catalog'
import { CUSTOM_CHECK_TIMEOUT_MS, MODEL_CATALOG_TTL_MS } from '@/core/constants'
import { mapCustomModel } from '@/core/presets/custom/from-capabilities'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import type { PricingInfo } from '@/core/pricing/types'
import type { UpaiModel } from '@/core/protocol/upai'
import { CUSTOM_FORBIDDEN_MESSAGE, CUSTOM_TOKEN_MESSAGE } from '@/core/providers/custom-messages'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import { isToolModel } from '@/core/tools/tool-types'

import { fallbackPricing } from '../pricing/live'
import { requestHeaders, requestJson } from '../providers/custom/http'
import { customRunPriceFromUsd } from '../providers/custom/pricing'
import { countActiveJobs } from './endpoint-active-jobs'
import { endpointPhase, recordHealthFromError, recordHealthOk } from './endpoint-health'
import {
  isEndpointUnreachable,
  markEndpointReachable,
  markEndpointUnreachable,
  readEndpointModels,
  writeEndpointModels,
} from './endpoint-model-cache'
import {
  type EndpointModelCache,
  type EndpointModelKind,
  isModelMissing,
} from './endpoint-model-file'
import { parseEndpointModels } from './endpoint-models'

export interface PresetSource {
  preset: VideoPreset | ImagePreset
  source: CatalogEntrySource
}

export interface KindCatalog {
  entries: CatalogEntry[]
  presets: PresetSource[]
}

interface KindCatalogParams {
  endpoint: CustomEndpoint
  cache: EndpointModelCache | null
  kind: EndpointModelKind
  models: readonly UpaiModel[]
  isUnreachable: boolean
}

export interface CatalogFromModelsParams {
  endpoint: CustomEndpoint
  video: readonly UpaiModel[]
  image: readonly UpaiModel[]
  isUnreachable: boolean
  cache?: EndpointModelCache | null
}

interface AvailabilityParams {
  endpointId: string
  fallback: ModelAvailability
  isMissing: boolean
  isUnreachable: boolean
}

interface EntryParams {
  preset: VideoPreset | ImagePreset
  model: UpaiModel
  endpoint: CustomEndpoint
  source: CatalogEntrySource
  availability: ModelAvailability
}

/** Maps one endpoint's cached model lists into catalog entries and presets. */
export async function loadEndpointCatalog(
  endpoint: CustomEndpoint,
  isForce: boolean,
): Promise<KindCatalog> {
  const cache = await endpointModels(endpoint, isForce)

  if (isNil(cache)) {
    return { entries: [], presets: [] }
  }

  const isUnreachable = isEndpointUnreachable(endpoint.id)

  return catalogFromModels({
    endpoint,
    video: cache.video,
    image: cache.image,
    isUnreachable,
    cache,
  })
}

/** Maps a known model list into entries without touching the cache or the network. */
export function catalogFromModels(params: CatalogFromModelsParams): KindCatalog {
  const { endpoint, video, image, isUnreachable, cache = null } = params

  return mergeCatalogs([
    buildKindCatalog({ endpoint, cache, kind: 'video', models: video, isUnreachable }),
    buildKindCatalog({ endpoint, cache, kind: 'image', models: image, isUnreachable }),
  ])
}

/** Refreshes a reached endpoint on a stale cache, and keeps the last good list on failure. */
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

    await writeEndpointModels({ endpointId: endpoint.id, kind: 'video', models: video })
    await writeEndpointModels({ endpointId: endpoint.id, kind: 'image', models: image })
    markEndpointReachable(endpoint.id)
    recordHealthOk(endpoint.id)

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
): Promise<readonly UpaiModel[]> {
  const payload = await requestJson({
    endpoint,
    path,
    init: { headers: requestHeaders(false), cache: 'no-store' },
    timeoutMs: CUSTOM_CHECK_TIMEOUT_MS,
  })

  return parseEndpointModels(payload, path)
}

function mergeCatalogs(catalogs: readonly KindCatalog[]): KindCatalog {
  return {
    entries: catalogs.flatMap((catalog) => {
      return catalog.entries
    }),
    presets: catalogs.flatMap((catalog) => {
      return catalog.presets
    }),
  }
}

function buildKindCatalog(params: KindCatalogParams): KindCatalog {
  const { endpoint, cache, kind, models, isUnreachable } = params
  const entries: CatalogEntry[] = []
  const presets: PresetSource[] = []

  for (const model of reject(models, isToolModel)) {
    const { preset, availability: mappedAvailability } = mapCustomModel({
      endpoint,
      model,
      maxUploadBytes: endpoint.lastHealth?.maxUploadBytes ?? null,
    })

    if (isNil(preset)) {
      continue
    }

    const source = sourceFor(endpoint, model)
    let isMissing = false

    if (!isNil(cache)) {
      isMissing = isModelMissing({ cache, kind, modelId: model.id })
    }

    const availability = availabilityFor({
      endpointId: endpoint.id,
      fallback: mappedAvailability,
      isMissing,
      isUnreachable,
    })

    entries.push(entryFor({ preset, model, endpoint, source, availability }))
    presets.push({ preset, source })
  }

  return { entries, presets }
}

function availabilityFor(params: AvailabilityParams): ModelAvailability {
  const { endpointId, fallback, isMissing, isUnreachable } = params
  const phase = endpointPhase(endpointId)

  if (phase === 'checking') {
    return { status: 'unverified', reason: CATALOG_CHECKING_REASON }
  }

  if (phase === 'unauthorized') {
    return { status: 'unverified', reason: CUSTOM_TOKEN_MESSAGE }
  }

  if (phase === 'forbidden') {
    return { status: 'unverified', reason: CUSTOM_FORBIDDEN_MESSAGE }
  }

  if (phase === 'unreachable' || phase === 'protocol' || isUnreachable) {
    return { status: 'unverified', reason: CATALOG_UNREACHABLE_REASON }
  }

  if (isMissing) {
    return { status: 'missing', reason: CATALOG_MISSING_REASON }
  }

  return fallback
}

function sourceFor(endpoint: CustomEndpoint, model: UpaiModel): CatalogEntrySource {
  const priceUnit = endpoint.pricing.mode === 'perSecond' ? 'second' : 'run'

  return {
    kind: 'custom',
    instanceId: endpoint.id,
    badge: endpoint.badge,
    workflowName: model.workflow?.name ?? null,
    local: true,
    priceUnit,
  }
}

function entryFor(params: EntryParams): CatalogEntry {
  const { preset, model, endpoint, source, availability } = params
  const status: ModelStatus = availability.status

  return {
    modelId: model.id,
    presetId: preset.id,
    provider: 'custom',
    status,
    reason: availability.reason,
    pricing: pricingFor(endpoint, model),
    source,
    preset,
  }
}

function pricingFor(endpoint: CustomEndpoint, model: UpaiModel): PricingInfo {
  const price = priceOf(endpoint, model)
  const fallback = fallbackPricing({ per_run: price })

  return {
    skus: fallback.skus,
    listSkus: fallback.listSkus,
    discount: fallback.discountPct,
    source: fallback.source,
    fetchedAt: new Date().toISOString(),
  }
}

function priceOf(endpoint: CustomEndpoint, model: UpaiModel): number {
  return (
    customRunPriceFromUsd({
      pricing: endpoint.pricing,
      modelUsd: model.pricing.per_run_usd,
      seconds: 1,
    }) ?? 0
  )
}
