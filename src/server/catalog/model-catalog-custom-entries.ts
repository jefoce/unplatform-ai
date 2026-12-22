import 'server-only'

import { isNil, reject } from 'lodash-es'

import { BRAND_KEYS, type BrandKey } from '@/core/brands'
import {
  CATALOG_CHECKING_REASON,
  CATALOG_MISSING_REASON,
  CATALOG_UNREACHABLE_REASON,
  type CatalogEndpointNotice,
  type CatalogEntry,
  type CatalogEntrySource,
  type ModelAvailability,
  type ModelStatus,
} from '@/core/catalog'
import { isOneOf } from '@/core/guards'
import { mapCustomModel } from '@/core/presets/custom/from-capabilities'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'
import type { PricingInfo } from '@/core/pricing/types'
import type { UpaiModel } from '@/core/protocol/upai'
import { CUSTOM_FORBIDDEN_MESSAGE, CUSTOM_TOKEN_MESSAGE } from '@/core/providers/custom-messages'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import { isToolModel } from '@/core/tools/tool-types'

import { endpointPhase } from '../health/endpoint-health'
import { fallbackPricing } from '../pricing/live'
import { customRunPriceFromUsd } from '../providers/custom/pricing'
import {
  type EndpointModelCache,
  type EndpointModelKind,
  isModelMissing,
} from './endpoint-model-file'

export interface PresetSource {
  preset: VideoPreset | ImagePreset
  source: CatalogEntrySource
}

export interface KindCatalog {
  entries: CatalogEntry[]
  presets: PresetSource[]
  endpointNotices: CatalogEndpointNotice[]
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

/**
 * Maps a known model list into entries without touching the cache or the network.
 */
export function catalogFromModels(params: CatalogFromModelsParams): KindCatalog {
  const { endpoint, video, image, isUnreachable, cache = null } = params

  return mergeCatalogs([
    buildKindCatalog({ endpoint, cache, kind: 'video', models: video, isUnreachable }),
    buildKindCatalog({ endpoint, cache, kind: 'image', models: image, isUnreachable }),
  ])
}

function mergeCatalogs(catalogs: readonly KindCatalog[]): KindCatalog {
  return {
    entries: catalogs.flatMap((catalog) => {
      return catalog.entries
    }),
    presets: catalogs.flatMap((catalog) => {
      return catalog.presets
    }),
    endpointNotices: catalogs.flatMap((catalog) => {
      return catalog.endpointNotices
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

  return { entries, presets, endpointNotices: [] }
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

function brandIconOf(icon: string | undefined): BrandKey | null {
  if (!isOneOf(BRAND_KEYS, icon)) {
    return null
  }

  return icon
}

function sourceFor(endpoint: CustomEndpoint, model: UpaiModel): CatalogEntrySource {
  const priceUnit = endpoint.pricing.mode === 'perSecond' ? 'second' : 'run'

  return {
    kind: 'custom',
    instanceId: endpoint.id,
    badge: endpoint.badge,
    workflowName: model.workflow?.name ?? null,
    local: true,
    icon: brandIconOf(model.icon),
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
