import 'server-only'

import { isNil, uniqBy } from 'lodash-es'

import { CATALOG_UNREACHABLE_REASON } from '@/core/catalog'
import { FETCH_TIMEOUTS } from '@/core/constants'
import type { MediaKind } from '@/core/media/media-types'
import type { ModelTier } from '@/core/models/model-constants'
import { TOOL_ROLE_BY_MODEL_ROLE } from '@/core/models/model-types'
import type { UpaiModel } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import {
  isVideoToolRole,
  type ToolAvailabilityEntry,
  type ToolRole,
  videoVariantOf,
} from '@/core/tools/tool-types'

import { isCustomEndpointMockMode } from '../config/mock-mode'
import { listBuiltinModels } from '../models/manifest'
import { isModelInstalled, isModelOutdated } from '../models/store'
import { getEndpointsSync } from '../providers/custom/endpoint-source'
import { runHealthProbe } from '../providers/custom/health'
import { requestHeaders, requestJson } from '../providers/custom/http'
import { parseUpaiModelList } from '../providers/custom/upai-model-list'
import { customMockCatalogForInstance } from '../providers/mock/custom-mock'
import { customToolEntries, derivedToolEntries, hasToolFeature } from './custom-tool-availability'
import { recordHealthFromError } from './endpoint-health'
import { readEndpointModels } from './endpoint-model-cache'
import type { EndpointModelCache } from './endpoint-model-file'

const TOOL_MODELS_PATH = '/api/v1/tools/models'

interface ToolPackState {
  installed: boolean
  downloadable: boolean
}

interface OutdatedToolEntry extends ToolAvailabilityEntry {
  outdated: boolean
}

export interface BuiltinToolModel {
  role: ToolRole
  modelId: string
  title: string
  kind: MediaKind
  pack: ToolPackState
  tier?: ModelTier
  installed?: boolean
  outdated?: boolean
  minFreeMemoryMb?: number
  sizeBytes?: number
}

/**
 * A built-in tool is usable while its pack is installed or still downloadable.
 */
export function availableBuiltinTools(models: readonly BuiltinToolModel[]): OutdatedToolEntry[] {
  return models
    .filter((model) => {
      return model.pack.installed || model.pack.downloadable
    })
    .map((model) => {
      return {
        role: model.role,
        engine: 'builtin',
        endpointId: null,
        modelId: model.modelId,
        title: model.title,
        kind: model.kind,
        maskMax: 0,
        priceUsd: null,
        tier: model.tier ?? null,
        installed: model.installed ?? model.pack.installed,
        outdated: model.outdated ?? false,
        minFreeMemoryMb: model.minFreeMemoryMb ?? null,
        sizeBytes: model.sizeBytes ?? null,
        toolOptions: [],
        restore: null,
        fps: null,
      }
    })
}

function cachedModels(cache: EndpointModelCache | null): readonly UpaiModel[] {
  if (isNil(cache)) {
    return []
  }

  return [...cache.video, ...cache.image]
}

function toolEntryKey(entry: ToolAvailabilityEntry): string {
  return `${entry.endpointId ?? ''}:${entry.modelId}:${entry.role}`
}

function mergeToolEntries(
  registry: readonly ToolAvailabilityEntry[],
  derived: readonly ToolAvailabilityEntry[],
): ToolAvailabilityEntry[] {
  return uniqBy([...registry, ...derived], toolEntryKey)
}

async function endpointTools(endpoint: CustomEndpoint): Promise<ToolAvailabilityEntry[]> {
  const probe = await runHealthProbe(endpoint)
  const cache = await readEndpointModels(endpoint.id)
  const models = cachedModels(cache)

  if (!probe.ok) {
    return derivedToolEntries({
      endpointId: endpoint.id,
      badge: endpoint.badge,
      features: [],
      models,
      reason: CATALOG_UNREACHABLE_REASON,
    })
  }

  const features = probe.health.features ?? []

  const derived = derivedToolEntries({
    endpointId: endpoint.id,
    badge: endpoint.badge,
    features,
    models,
    reason: null,
  })

  if (!hasToolFeature(features)) {
    return derived
  }

  try {
    const payload = await requestJson({
      endpoint,
      path: TOOL_MODELS_PATH,
      init: { headers: requestHeaders(false) },
      timeoutMs: FETCH_TIMEOUTS.meta,
    })

    const parsed = parseUpaiModelList(payload)

    if (isNil(parsed)) {
      return derived
    }

    const registry = customToolEntries({
      endpointId: endpoint.id,
      badge: endpoint.badge,
      features,
      models: parsed.data,
    })

    return mergeToolEntries(registry, derived)
  } catch (error) {
    // One failing endpoint must not hide the tools of the others.
    recordHealthFromError({
      endpointId: endpoint.id,
      error,
      source: 'catalog',
      isJobRunning: false,
    })

    return derived
  }
}

async function builtinTools(): Promise<BuiltinToolModel[]> {
  const models = await Promise.all(
    listBuiltinModels().map(async (model) => {
      const toolRole = TOOL_ROLE_BY_MODEL_ROLE[model.role]

      if (isNil(toolRole)) {
        return null
      }

      const [isInstalled, isOutdated] = await Promise.all([
        isModelInstalled(model),
        isModelOutdated(model),
      ])

      let kind: 'image' | 'video' = 'image'

      if (isVideoToolRole(toolRole)) {
        kind = 'video'
      }

      return {
        role: toolRole,
        modelId: model.id,
        title: model.name,
        kind,
        pack: { installed: isInstalled, downloadable: !isInstalled },
        tier: model.tier,
        installed: isInstalled,
        outdated: isOutdated,
        minFreeMemoryMb: model.minFreeMemoryMb,
        sizeBytes: model.archiveBytes,
      }
    }),
  )

  return models.flatMap((model) => {
    if (isNil(model)) {
      return []
    }

    const videoRole = videoVariantOf(model.role)

    if (isNil(videoRole)) {
      return [model]
    }

    return [model, { ...model, role: videoRole, kind: 'video' as const }]
  })
}

function mockToolEntries(): ToolAvailabilityEntry[] {
  const entries = getEndpointsSync()
    .filter((endpoint) => {
      return endpoint.enabled
    })
    .flatMap((endpoint) => {
      const catalog = customMockCatalogForInstance(endpoint.id)
      const reason = catalog.isReachable ? null : CATALOG_UNREACHABLE_REASON

      return derivedToolEntries({
        endpointId: endpoint.id,
        badge: endpoint.badge,
        features: [],
        models: [...catalog.video, ...catalog.image],
        reason,
      })
    })

  const reachable = entries.filter((entry) => {
    return isNil(entry.reason)
  })

  const unreachable = entries.filter((entry) => {
    return !isNil(entry.reason)
  })

  return uniqBy([...reachable, ...unreachable], (entry) => {
    return `${entry.modelId}:${entry.role}`
  })
}

async function customTools(): Promise<ToolAvailabilityEntry[]> {
  if (isCustomEndpointMockMode()) {
    return [
      ...mockToolEntries(),
      {
        role: 'inpaint',
        engine: 'custom',
        endpointId: 'mock-ready',
        modelId: 'mock-inpaint',
        title: 'Mock Inpaint',
        kind: 'image',
        maskMax: 1,
        priceUsd: null,
        tier: null,
        installed: true,
        minFreeMemoryMb: null,
        sizeBytes: null,
        toolOptions: [],
        restore: null,
        fps: null,
      },
    ]
  }

  const endpoints = getEndpointsSync().filter((endpoint) => {
    return endpoint.enabled
  })

  const groups = await Promise.all(
    endpoints.map((endpoint) => {
      return endpointTools(endpoint)
    }),
  )

  return groups.flat()
}

/**
 * Lists every tool this install can run.
 */
export async function listAvailableTools(): Promise<ToolAvailabilityEntry[]> {
  const builtin = availableBuiltinTools(await builtinTools())
  const custom = await customTools()

  return [...builtin, ...custom]
}
