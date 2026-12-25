import type { ToolAvailableQuery } from '@/core/api/tools'

import { withQuery } from './query'

export const REMOTE_STATUS_KEY = '/api/remote/status'
export const HEALTH_KEY = '/api/health'
export const CREDITS_KEY = '/api/credits'
export const SECRETS_KEY = '/api/settings/secrets'
export const ENGINE_DEVICE_KEY = '/api/settings/engine-device'
export const ENGINE_PACKS_KEY = '/api/engines/packs'
export const MLX_KEY = '/api/mlx'
export const MLX_TERMS_KEY = `${MLX_KEY}/terms`
export const MODEL_SITES_KEY = '/api/model-sites'
export const OPENROUTER_CONNECT_KEY = '/api/connections/openrouter'
export const R2_CONNECT_KEY = '/api/connections/r2'
export const MODELS_KEY = '/api/models'
export const BUILTIN_MODELS_KEY = '/api/models/builtin'
export const STORAGE_KEY = '/api/storage'
export const SYSTEM_CAPABILITIES_KEY = '/api/system/capabilities'
export const ENDPOINTS_KEY = '/api/endpoints'
export const HISTORY_FACETS_PATH = '/api/history/facets'
export const IMAGES_KEY = '/api/images'
export const ACTIVE_IMAGES_KEY = withQuery(IMAGES_KEY, { active: '1' })
export const TOOLS_KEY = '/api/tools'

/**
 * Edits still running into another video, and failed ones nobody dismissed.
 */
export const EDIT_RUNS_KEY = '/api/generations?attached=1'
export const SCENES_KEY = '/api/scenes'
export const TOOLS_AVAILABLE_PREFIX = '/api/tools/available'
export const CLEAN_UP_ENGINES_KEY = '/api/tools/clean-up/engines'
const EDITS_KEY = '/api/edits'

const GENERATION_ESTIMATE_URL = '/api/generations/estimate'

export const IMAGE_ESTIMATE_URL = '/api/images/estimate'

export type GenerationEstimateKey = readonly [string, string]
export type ImageEstimateKey = readonly [string, string]

export function modelPath(id: string): string {
  return `${MODELS_KEY}/${encodeURIComponent(id)}`
}

export function modelDownloadPath(id: string): string {
  return `${modelPath(id)}/download`
}

export function modelCancelPath(id: string): string {
  return `${modelPath(id)}/cancel`
}

export function enginePackPath(id: string): string {
  return `${ENGINE_PACKS_KEY}/${encodeURIComponent(id)}`
}

export function enginePackDownloadPath(id: string): string {
  return `${enginePackPath(id)}/download`
}

export function enginePackCancelPath(id: string): string {
  return `${enginePackPath(id)}/cancel`
}

export function toolKey(id: string): string {
  return `${TOOLS_KEY}/${id}`
}

/**
 * SWR key for one record's edit stack.
 */
export function editStackKey(recordId: string): string {
  return `${EDITS_KEY}/${encodeURIComponent(recordId)}`
}

/**
 * SWR key for one image record.
 */
export function imageRecordKey(recordId: string): string {
  return `${IMAGES_KEY}/${encodeURIComponent(recordId)}`
}

/**
 * SWR key for the available tools.
 * The query narrows by role and kind.
 */
export function toolsAvailableKey(query: ToolAvailableQuery): string {
  return withQuery(TOOLS_AVAILABLE_PREFIX, { role: query.role, kind: query.kind })
}

/** SWR key for one price-only estimate body. */
export function generationEstimateKey(json: string): GenerationEstimateKey {
  return [GENERATION_ESTIMATE_URL, json]
}

/** SWR key for one image price-only estimate body. */
export function imageEstimateKey(json: string): ImageEstimateKey {
  return [IMAGE_ESTIMATE_URL, json]
}

/** True for both estimate keys, so a saved key can refresh every price. */
export function isEstimateKey(key: unknown): boolean {
  if (!Array.isArray(key)) {
    return false
  }

  return key[0] === GENERATION_ESTIMATE_URL || key[0] === IMAGE_ESTIMATE_URL
}

/**
 * One video record read on its own, for a run that has no card.
 */
export function generationRecordKey(id: string): string {
  return `/api/generations?ids=${encodeURIComponent(id)}`
}
