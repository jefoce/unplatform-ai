import 'server-only'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import { MEDIA_KINDS, type MediaKind } from '@/core/media/media-types'
import type { UpaiModel } from '@/core/protocol/upai'
import type { UpaiRestoreLabel, UpaiToolOption } from '@/core/protocol/upai-tools'
import {
  TOOL_FEATURES,
  TOOL_RANGE_FEATURE,
  TOOL_V2_FEATURE,
  type ToolAvailabilityEntry,
  type ToolRole,
  toolRoleFromProtocol,
  videoToolRole,
} from '@/core/tools/tool-types'

export interface CustomToolParams {
  endpointId: string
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
  features: readonly string[]
  model: UpaiModel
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
  role: ToolRole
  kind: MediaKind
  model: UpaiModel
  isV2: boolean
}

function entryOf(params: EntryParams): ToolAvailabilityEntry {
  const { endpointId, role, kind, model, isV2 } = params

  return {
    role,
    engine: 'custom',
    provider: 'custom',
    endpointId,
    modelId: model.id,
    title: model.name,
    kind,
    maskMax: maskMaxOf(model),
    tier: null,
    installed: true,
    minFreeMemoryMb: null,
    sizeBytes: null,
    toolOptions: toolOptionsOf(model, isV2),
    restore: restoreOf(model, isV2),
    fps: fpsOf(model),
  }
}

function toolEntryFor(params: ToolEntryParams): ToolAvailabilityEntry | null {
  const { endpointId, features, model } = params

  if (!isOneOf(MEDIA_KINDS, model.kind) || model.status !== 'ready') {
    return null
  }

  const isV2 = features.includes(TOOL_V2_FEATURE)
  const baseRole = toolRoleFromProtocol(model.role, isV2)

  if (isNil(baseRole)) {
    return null
  }

  let role = baseRole

  if (model.kind === 'video') {
    role = videoToolRole(baseRole)
  }

  if (!isRangeReady({ model, role, features })) {
    return null
  }

  return entryOf({ endpointId, role, kind: model.kind, model, isV2 })
}

/**
 * Picks the tool models of one endpoint.
 * An endpoint without the tools feature yields nothing.
 */
export function customToolEntries(params: CustomToolParams): ToolAvailabilityEntry[] {
  const { endpointId, features, models } = params

  if (!hasToolFeature(features)) {
    return []
  }

  return models.flatMap((model) => {
    const entry = toolEntryFor({ endpointId, features, model })

    if (isNil(entry)) {
      return []
    }

    return [entry]
  })
}
