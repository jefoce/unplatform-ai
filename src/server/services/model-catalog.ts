import 'server-only'

import { isNil } from 'lodash-es'

import { CATALOG_UNREACHABLE_REASON, type CatalogEntry, type ModelCatalog } from '@/core/catalog'
import { MODEL_CATALOG_TTL_MS } from '@/core/constants'
import { findPreset, setRuntimeVideoPresets } from '@/core/presets'
import { isImagePreset, isVideoPreset } from '@/core/presets/common/preset-kind'
import { isCustomPresetId } from '@/core/presets/custom'
import { findImagePreset, setRuntimeImagePresets } from '@/core/presets/image'
import type { ImagePreset } from '@/core/presets/image/types'
import type { VideoPreset } from '@/core/presets/video/types'

import { registerSecretsListener } from '../secrets'
import { createTtlCache } from '../sync/ttl-cache'
import { clearEndpointModelCache, toolModelPresetIds } from './endpoint-model-cache'
import {
  clearCustomCatalog,
  type CustomCatalogData,
  ensureCustomCatalog,
  findCustomPreset,
  refreshCustomCatalog,
} from './model-catalog-custom'
import type { PresetSource } from './model-catalog-custom-entries'
import { loadStaticEntries, STATIC_CATALOG_SOURCE } from './model-catalog-static'
import { listAvailableTools } from './tool-availability'

const cache = createTtlCache<CatalogEntry[]>({
  key: 'modelCatalogStatic',
  okTtlMs: MODEL_CATALOG_TTL_MS,
  failTtlMs: MODEL_CATALOG_TTL_MS,
})

interface GetModelCatalogParams {
  isRefreshCustom?: boolean
  isForce?: boolean
}

interface RefreshFailureParams {
  custom: CustomCatalogData
  isRefreshCustom?: boolean
  isForce?: boolean
}

/** Static entries from the TTL cache next to the cached custom entries. */
export async function getModelCatalog(params: GetModelCatalogParams = {}): Promise<ModelCatalog> {
  const { isRefreshCustom = false, isForce = false } = params

  const [entries, custom] = await Promise.all([
    cache.get('static', loadStaticEntries),
    ensureCustomCatalog({ isRefresh: isRefreshCustom, isForce }),
  ])

  if (isRefreshCustom && isForce) {
    // The tools list lives on its own route, so a forced refresh reads it too.
    await listAvailableTools()
  }

  const toolPresetIds = await toolModelPresetIds()
  const refreshError = refreshFailure({ custom, isRefreshCustom, isForce })

  const catalog: ModelCatalog = {
    entries: [...entries, ...custom.entries],
    fetchedAt: new Date().toISOString(),
    toolModelPresetIds: [...toolPresetIds],
    endpointNotices: custom.endpointNotices,
  }

  if (isNil(refreshError)) {
    return catalog
  }

  return { ...catalog, refreshError }
}

/**
 * Reason a manual refresh could not reach an endpoint.
 * Only a forced refresh reports, so a background open never raises an error.
 */
function refreshFailure(params: RefreshFailureParams): string | null {
  const { custom, isRefreshCustom = false, isForce = false } = params

  if (!isRefreshCustom || !isForce) {
    return null
  }

  const hasUnreachable = custom.entries.some((entry) => {
    return entry.reason === CATALOG_UNREACHABLE_REASON
  })

  if (!hasUnreachable) {
    return null
  }

  return CATALOG_UNREACHABLE_REASON
}

/** Drops the cached catalog and custom model memory after settings change. */
export function clearModelCatalog(): void {
  cache.clear()
  clearCustomCatalog()
  clearEndpointModelCache()
  setRuntimeVideoPresets([])
  setRuntimeImagePresets([])
}

/** Drops the cached catalog when any key changes. */
export function registerModelCatalogSecretsListener(): void {
  registerSecretsListener('model-catalog', () => {
    clearModelCatalog()
  })
}

/** Catalog-aware preset lookup for submit, regenerate and reuse. */
export async function findPresetAny(presetId: string): Promise<PresetSource | null> {
  if (isCustomPresetId(presetId)) {
    return findCustomPresetAfterRefresh(presetId)
  }

  const video = findPreset(presetId)

  if (!isNil(video)) {
    return { preset: video, source: STATIC_CATALOG_SOURCE }
  }

  const image = findImagePreset(presetId)

  if (!isNil(image)) {
    return { preset: image, source: STATIC_CATALOG_SOURCE }
  }

  return null
}

/** Checks the custom index first, then refreshes once before giving up. */
async function findCustomPresetAfterRefresh(presetId: string): Promise<PresetSource | null> {
  const cached = findCustomPreset(presetId)

  if (!isNil(cached)) {
    return cached
  }

  const data = await refreshCustomCatalog()

  if (isNil(data)) {
    await refreshCustomCatalog()
  }

  return findCustomPreset(presetId)
}

/** Catalog-aware video lookup. Returns null for an image preset or an unknown id. */
export async function findVideoPresetAny(presetId: string): Promise<VideoPreset | null> {
  const found = await findPresetAny(presetId)

  if (isNil(found) || !isVideoPreset(found.preset)) {
    return null
  }

  return found.preset
}

/** Catalog-aware image lookup. Returns null for a video preset or an unknown id. */
export async function findImagePresetAny(presetId: string): Promise<ImagePreset | null> {
  const found = await findPresetAny(presetId)

  if (isNil(found) || !isImagePreset(found.preset)) {
    return null
  }

  return found.preset
}
