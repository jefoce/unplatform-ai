import 'server-only'

import { isNil } from 'lodash-es'

import { FETCH_TIMEOUTS } from '@/core/constants'
import { isOneOf } from '@/core/guards'
import { MEDIA_KINDS, type MediaKind } from '@/core/media/media-types'
import { type ModelTier, TOOL_ROLE_BY_MODEL_ROLE } from '@/core/models/model-types'
import { UpaiModelListSchema } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import {
  TOOL_FEATURES,
  TOOL_RANGE_FEATURE,
  type ToolAvailabilityEntry,
  type ToolRole,
  toolRoleFromProtocol,
} from '@/core/tools/tool-types'

import { isCustomEndpointMockMode } from '../config/mock-mode'
import { listBuiltinModels } from '../models/manifest'
import { isModelInstalled } from '../models/store'
import { getEndpointsSync } from '../providers/custom/endpoint-source'
import { runHealthProbe } from '../providers/custom/health'
import { requestHeaders, requestJson } from '../providers/custom/http'
import { recordHealthFromError } from './endpoint-health'

const TOOL_MODELS_PATH = '/api/v1/tools/models'

interface ToolPackState {
  installed: boolean
  downloadable: boolean
}

export interface BuiltinToolModel {
  role: ToolRole
  modelId: string
  title: string
  kind: MediaKind
  pack: ToolPackState
  tier?: ModelTier
  installed?: boolean
  minFreeMemoryMb?: number
  sizeBytes?: number
}

interface CustomToolMasks {
  max?: number
}

interface CustomToolCapabilities {
  masks?: CustomToolMasks
}

interface CustomToolModel {
  id: string
  name: string
  kind: string
  status: string
  role?: string
  input_kind?: string
  capabilities?: CustomToolCapabilities
}

export interface CustomToolParams {
  endpointId: string
  features: readonly string[]
  models: readonly CustomToolModel[]
}

/**
 * A built-in tool is usable while its pack is installed or still downloadable.
 */
export function availableBuiltinTools(
  models: readonly BuiltinToolModel[],
): ToolAvailabilityEntry[] {
  return models
    .filter((model) => {
      return model.pack.installed || model.pack.downloadable
    })
    .map((model) => {
      return {
        role: model.role,
        engine: 'builtin',
        provider: null,
        endpointId: null,
        modelId: model.modelId,
        title: model.title,
        kind: model.kind,
        maskMax: 0,
        tier: model.tier ?? null,
        installed: model.installed ?? model.pack.installed,
        minFreeMemoryMb: model.minFreeMemoryMb ?? null,
        sizeBytes: model.sizeBytes ?? null,
      }
    })
}

function hasToolFeature(features: readonly string[]): boolean {
  return features.some((feature) => {
    return isOneOf(TOOL_FEATURES, feature)
  })
}

interface ToolEntryParams {
  endpointId: string
  features: readonly string[]
  model: CustomToolModel
}

interface RangeReadyParams {
  model: CustomToolModel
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

function toolEntryFor(params: ToolEntryParams): ToolAvailabilityEntry | null {
  const { endpointId, features, model } = params
  const role = toolRoleFromProtocol(model.role)

  if (isNil(role) || model.status !== 'ready' || !isOneOf(MEDIA_KINDS, model.kind)) {
    return null
  }

  if (!isRangeReady({ model, role, features })) {
    return null
  }

  return {
    role,
    engine: 'custom',
    provider: 'custom',
    endpointId,
    modelId: model.id,
    title: model.name,
    kind: model.kind,
    maskMax: model.capabilities?.masks?.max ?? 0,
    tier: null,
    installed: true,
    minFreeMemoryMb: null,
    sizeBytes: null,
  }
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

async function endpointTools(endpoint: CustomEndpoint): Promise<ToolAvailabilityEntry[]> {
  const probe = await runHealthProbe(endpoint)

  if (!probe.ok) {
    return []
  }

  const features = probe.health.features ?? []

  if (!hasToolFeature(features)) {
    return []
  }

  try {
    const payload = await requestJson({
      endpoint,
      path: TOOL_MODELS_PATH,
      init: { headers: requestHeaders(false) },
      timeoutMs: FETCH_TIMEOUTS.meta,
    })

    const parsed = UpaiModelListSchema.safeParse(payload)

    if (!parsed.success) {
      return []
    }

    return customToolEntries({ endpointId: endpoint.id, features, models: parsed.data.data })
  } catch (error) {
    // One failing endpoint must not hide the tools of the others.
    recordHealthFromError({
      endpointId: endpoint.id,
      error,
      source: 'catalog',
      isJobRunning: false,
    })

    return []
  }
}

function videoToolRole(role: ToolRole): ToolRole | null {
  if (role === 'upscale') {
    return 'upscale_video'
  }

  if (role === 'remove_background') {
    return 'remove_background_video'
  }

  return null
}

async function builtinTools(): Promise<BuiltinToolModel[]> {
  const models = await Promise.all(
    listBuiltinModels().map(async (model) => {
      const toolRole = TOOL_ROLE_BY_MODEL_ROLE[model.role]

      if (isNil(toolRole)) {
        return null
      }

      const isInstalled = await isModelInstalled(model)

      return {
        role: toolRole,
        modelId: model.id,
        title: model.id,
        kind: 'image' as const,
        pack: { installed: isInstalled, downloadable: !isInstalled },
        tier: model.tier,
        installed: isInstalled,
        minFreeMemoryMb: model.minFreeMemoryMb,
        sizeBytes: model.archiveBytes,
      }
    }),
  )

  return models.flatMap((model) => {
    if (isNil(model)) {
      return []
    }

    const videoRole = videoToolRole(model.role)

    if (isNil(videoRole)) {
      return [model]
    }

    return [model, { ...model, role: videoRole, kind: 'video' as const }]
  })
}

async function customTools(): Promise<ToolAvailabilityEntry[]> {
  if (isCustomEndpointMockMode()) {
    return [
      {
        role: 'inpaint',
        engine: 'custom',
        provider: 'custom',
        endpointId: 'mock-ready',
        modelId: 'mock-inpaint',
        title: 'Mock Inpaint',
        kind: 'image',
        maskMax: 1,
        tier: null,
        installed: true,
        minFreeMemoryMb: null,
        sizeBytes: null,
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
