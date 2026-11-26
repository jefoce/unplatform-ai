import 'server-only'

import { isNil } from 'lodash-es'

import { isOneOf } from '@/core/guards'
import { MEDIA_KINDS, type MediaKind } from '@/core/media/media-types'
import type { UpaiModel } from '@/core/protocol/upai'
import type { UpaiRestoreLabel, UpaiToolOption } from '@/core/protocol/upai-tools'
import {
  TOOL_FEATURES,
  TOOL_RANGE_FEATURE,
  type ToolAvailabilityEntry,
  type ToolRole,
  toolRoleFromProtocol,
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

  if (role !== 'upscale' || model.kind !== 'video') {
    return true
  }

  return model.input_kind === 'video' && features.includes(TOOL_RANGE_FEATURE)
}

function maskMaxOf(model: UpaiModel): number {
  return model.capabilities.masks?.max ?? 0
}

function toolOptionsOf(model: UpaiModel): UpaiToolOption[] {
  return model.capabilities.tool_options ?? []
}

function restoreOf(model: UpaiModel): UpaiRestoreLabel | null {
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
}

function entryOf(params: EntryParams): ToolAvailabilityEntry {
  const { endpointId, role, kind, model } = params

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
    toolOptions: toolOptionsOf(model),
    restore: restoreOf(model),
    fps: fpsOf(model),
  }
}

function toolEntryFor(params: ToolEntryParams): ToolAvailabilityEntry | null {
  const { endpointId, features, model } = params
  const role = toolRoleFromProtocol(model.role)

  if (isNil(role) || model.status !== 'ready' || !isOneOf(MEDIA_KINDS, model.kind)) {
    return null
  }

  if (!isRangeReady({ model, role, features })) {
    return null
  }

  return entryOf({ endpointId, role, kind: model.kind, model })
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
