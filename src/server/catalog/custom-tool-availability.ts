import 'server-only'

import { isNil } from 'lodash-es'

import { CATALOG_STALE_REASON } from '@/core/catalog'
import { isOneOf } from '@/core/guards'
import { MEDIA_KINDS, type MediaKind } from '@/core/media/media-types'
import type { UpaiModel } from '@/core/protocol/upai'
import type { UpaiRestoreLabel, UpaiToolOption } from '@/core/protocol/upai-tools'
import type { ToolSizeTable } from '@/core/tools/tool-size-table'
import {
  TOOL_FEATURES,
  TOOL_RANGE_FEATURE,
  TOOL_V2_FEATURE,
  type ToolAvailabilityEntry,
  type ToolRole,
  toolRoleForModel,
  toolRoleFromProtocol,
  videoVariantOf,
} from '@/core/tools/tool-types'

export interface CustomToolParams {
  endpointId: string
  badge?: string | null
  features: readonly string[]
  models: readonly UpaiModel[]
}

export function hasToolFeature(features: readonly string[]): boolean {
  return features.some((feature) => {
    return isOneOf(TOOL_FEATURES, feature)
  })
}

interface ToolEntryParams {
  endpointId: string
  badge?: string | null
  features: readonly string[]
  model: UpaiModel
  role: ToolRole | null
  shouldCheckRange: boolean
  reason: string | null
}

interface RangeReadyParams {
  model: UpaiModel
  role: ToolRole
  features: readonly string[]
}

function isRangeReady(params: RangeReadyParams): boolean {
  const { model, role, features } = params

  if (role !== 'upscale' && role !== 'upscale_video') {
    return true
  }

  if (model.kind !== 'video') {
    return true
  }

  return model.input_kind === 'video' && features.includes(TOOL_RANGE_FEATURE)
}

function maskMaxOf(model: UpaiModel): number {
  return model.capabilities.masks?.max ?? 0
}

function sizeTableOf(model: UpaiModel): ToolSizeTable {
  const caps = model.capabilities

  return {
    defaultResolution: caps.default_resolution,
    defaultAspectRatio: caps.default_aspect_ratio,
    sizes: caps.sizes,
  }
}

function toolOptionsOf(model: UpaiModel, isV2: boolean): UpaiToolOption[] {
  if (!isV2) {
    return []
  }

  return model.capabilities.tool_options ?? []
}

function restoreOf(model: UpaiModel, isV2: boolean): UpaiRestoreLabel | null {
  if (!isV2) {
    return null
  }

  return model.capabilities.restore ?? null
}

function fpsOf(model: UpaiModel): number | null {
  return model.capabilities.fps ?? null
}

interface EntryParams {
  endpointId: string
  badge?: string | null
  role: ToolRole
  kind: MediaKind
  model: UpaiModel
  isV2: boolean
  reason: string | null
}

function entryOf(params: EntryParams): ToolAvailabilityEntry {
  const { endpointId, badge, role, kind, model, isV2, reason } = params
  const runPrice = model.pricing.per_run_usd
  const priceUsd = runPrice > 0 ? runPrice : null

  const entry: ToolAvailabilityEntry = {
    role,
    engine: 'custom',
    endpointId,
    modelId: model.id,
    title: model.name,
    kind,
    maskMax: maskMaxOf(model),
    priceUsd,
    tier: null,
    installed: true,
    outdated: false,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: toolOptionsOf(model, isV2),
    sizeTable: sizeTableOf(model),
    restore: restoreOf(model, isV2),
    fps: fpsOf(model),
    reason,
  }

  if (isNil(badge)) {
    return entry
  }

  return { ...entry, badge }
}

function toolStatusReason(model: UpaiModel): string | null {
  if (model.status === 'ready') {
    return null
  }

  return model.status_reason ?? CATALOG_STALE_REASON
}

function toolEntryFor(params: ToolEntryParams): ToolAvailabilityEntry | null {
  const { endpointId, badge, features, model, role: baseRole, shouldCheckRange, reason } = params

  if (!isOneOf(MEDIA_KINDS, model.kind)) {
    return null
  }

  if (model.status === 'invalid') {
    return null
  }

  if (isNil(baseRole)) {
    return null
  }

  const isV2 = features.includes(TOOL_V2_FEATURE)
  const isReady = model.status === 'ready'
  let role = baseRole

  if (model.kind === 'video') {
    role = videoVariantOf(baseRole) ?? baseRole
  }

  if (shouldCheckRange && isReady && !isRangeReady({ model, role, features })) {
    return null
  }

  return entryOf({
    endpointId,
    badge,
    role,
    kind: model.kind,
    model,
    isV2,
    reason: reason ?? toolStatusReason(model),
  })
}

/**
 * Picks the tool models of one endpoint.
 * An endpoint without the tools feature yields nothing.
 */
export function customToolEntries(params: CustomToolParams): ToolAvailabilityEntry[] {
  const { endpointId, badge, features, models } = params

  if (!hasToolFeature(features)) {
    return []
  }

  const isV2 = features.includes(TOOL_V2_FEATURE)

  return models.flatMap((model) => {
    const entry = toolEntryFor({
      endpointId,
      badge,
      features,
      model,
      role: toolRoleFromProtocol(model.role, isV2),
      shouldCheckRange: true,
      reason: null,
    })

    if (isNil(entry)) {
      return []
    }

    return [entry]
  })
}

interface DerivedToolParams {
  endpointId: string
  badge?: string | null
  features: readonly string[]
  models: readonly UpaiModel[]
  reason: string | null
}

/**
 * Tool entries for every model with a protocol tool role.
 * Runs even when the endpoint lists no tools feature or tools models.
 */
export function derivedToolEntries(params: DerivedToolParams): ToolAvailabilityEntry[] {
  const { endpointId, badge, features, models, reason } = params

  return models.flatMap((model) => {
    const entry = toolEntryFor({
      endpointId,
      badge,
      features,
      model,
      role: toolRoleForModel(model),
      shouldCheckRange: false,
      reason,
    })

    if (isNil(entry)) {
      return []
    }

    return [entry]
  })
}
