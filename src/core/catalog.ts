import { isNil } from 'lodash-es'

import type { BrandKey } from './brands'
import { presetText } from './mlx/mlx-text'
import type { ImagePreset } from './presets/image/types'
import { EDIT_UNCHECKED, type VideoEditSupport } from './presets/video/edit'
import type { VideoPreset } from './presets/video/types'
import type { PricingInfo } from './pricing/types'
import { CUSTOM_MISSING_MESSAGE, CUSTOM_STALE_MESSAGE } from './providers/custom-messages'
import type { ProviderKindId } from './providers/types'

export const CATALOG_UNREACHABLE_REASON = 'ComfyUI is not reachable.'
export const CATALOG_CHECK_FAILED_REASON = 'Could not check this model. Try again.'
export const CATALOG_CHECKING_REASON = 'Checking ComfyUI…'
export const CATALOG_MISSING_REASON = CUSTOM_MISSING_MESSAGE
export const CATALOG_STALE_REASON = CUSTOM_STALE_MESSAGE

export const MODEL_STATUSES = [
  'available',
  'unverified',
  'missing',
  'invalid',
  'no_provider',
] as const

export type ModelStatus = (typeof MODEL_STATUSES)[number]

export interface ModelAvailability {
  status: ModelStatus
  reason: string | null
}

export interface CatalogEntrySource {
  kind: ProviderKindId
  instanceId: string
  badge: string | null
  workflowName: string | null
  local: boolean

  /** Icon the user picked for a local model. The badge stands in when unset. */
  icon?: BrandKey | null

  /** Price suffix for the picker. Static presets leave it unset. */
  priceUnit?: 'run' | 'second'
}

export interface CatalogEntry {
  modelId: string
  presetId: string
  provider: ProviderKindId | null
  status: ModelStatus
  reason: string | null
  pricing: PricingInfo | null
  source: CatalogEntrySource

  /** Whether the model edits videos right now. Absent for models that never do. */
  edit?: VideoEditSupport

  /** Runtime preset for dynamic models, absent for the static ones. */
  preset?: VideoPreset | ImagePreset
}

export interface CatalogEndpointNotice {
  endpointId: string
  badge: string | null
  message: string
}

export interface ModelCatalog {
  entries: readonly CatalogEntry[]
  fetchedAt: string

  /**
   * Custom preset ids that belong to tool engines only.
   */
  toolModelPresetIds: readonly string[]

  /**
   * Per-endpoint notices shown above the custom models in the picker.
   */
  endpointNotices: readonly CatalogEndpointNotice[]

  /**
   * Why a manual refresh could not reach an endpoint. Absent when it reached all.
   */
  refreshError?: string | null
}

/** Why a chosen model that is in no list cannot run. */
export function missingModelReason(presetId: string): string {
  return presetText(presetId, CATALOG_MISSING_REASON)
}

/**
 * Reason for an existing entry.
 * Null when it is ready.
 */
export function catalogEntryReason(entry: CatalogEntry): string | null {
  if (entry.status === 'unverified') {
    return presetText(entry.presetId, entry.reason ?? CATALOG_UNREACHABLE_REASON)
  }

  if (entry.status === 'missing' || entry.status === 'no_provider' || entry.status === 'invalid') {
    return presetText(entry.presetId, entry.reason ?? CATALOG_MISSING_REASON)
  }

  if (!isNil(entry.reason)) {
    return presetText(entry.presetId, CATALOG_STALE_REASON)
  }

  return null
}

/**
 * Why a listed model cannot edit, null when it can or nothing is known yet.
 */
export function editReasonOf(entry: CatalogEntry | null | undefined): string | null {
  if (isNil(entry) || entry.status === 'no_provider') {
    return null
  }

  if (isNil(entry.edit)) {
    return EDIT_UNCHECKED
  }

  return entry.edit.reason
}

/**
 * Reason that blocks a run.
 * A stale export stays runnable, its warning stays in the row.
 */
export function catalogEntryBlocker(entry: CatalogEntry): string | null {
  if (entry.status === 'available') {
    return null
  }

  return catalogEntryReason(entry)
}
