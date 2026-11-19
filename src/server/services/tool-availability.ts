import 'server-only'

import { FETCH_TIMEOUTS } from '@/core/constants'
import { isOneOf } from '@/core/guards'
import { MEDIA_KINDS, type MediaKind } from '@/core/media/media-types'
import { UpaiModelListSchema } from '@/core/protocol/upai'
import type { CustomEndpoint } from '@/core/schemas/custom-endpoint'
import {
  TOOL_FEATURE,
  TOOL_ROLES,
  type ToolAvailabilityEntry,
  type ToolRole,
} from '@/core/tools/tool-types'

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
}

interface CustomToolModel {
  id: string
  name: string
  kind: string
  status: string
  role?: string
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
      }
    })
}

/**
 * Picks the tool models of one endpoint.
 * An endpoint without the tools feature yields nothing.
 */
export function customToolEntries(params: CustomToolParams): ToolAvailabilityEntry[] {
  const { endpointId, features, models } = params

  if (!features.includes(TOOL_FEATURE)) {
    return []
  }

  return models.flatMap((model) => {
    if (model.status !== 'ready') {
      return []
    }

    if (!isOneOf(TOOL_ROLES, model.role)) {
      return []
    }

    if (!isOneOf(MEDIA_KINDS, model.kind)) {
      return []
    }

    return [
      {
        role: model.role,
        engine: 'custom',
        provider: 'custom',
        endpointId,
        modelId: model.id,
        title: model.name,
        kind: model.kind,
      },
    ]
  })
}

async function endpointTools(endpoint: CustomEndpoint): Promise<ToolAvailabilityEntry[]> {
  const probe = await runHealthProbe(endpoint)

  if (!probe.ok) {
    return []
  }

  const features = probe.health.features ?? []

  if (!features.includes(TOOL_FEATURE)) {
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

async function customTools(): Promise<ToolAvailabilityEntry[]> {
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
 * The built-in pack manifest arrives with the model manager, so it is empty for now.
 */
export async function listAvailableTools(): Promise<ToolAvailabilityEntry[]> {
  const builtin = availableBuiltinTools([])
  const custom = await customTools()

  return [...builtin, ...custom]
}
