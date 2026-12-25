import { isEmpty, isNil } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import type { MediaKind } from '@/core/media/media-types'
import type { GeneratorTab } from '@/core/schemas/generation-record'
import {
  isRecordSource,
  type ToolBinding,
  toolBindingForCreate,
  type ToolSource,
  toolSourceForCreate,
} from '@/core/schemas/tool-record'
import { TOOL_CATALOG, type ToolCatalogEntry } from '@/core/tools/tool-catalog'
import { type ToolInputs, ToolInputsSchema } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import {
  isVideoToolRole,
  type TOOL_ENGINES,
  type ToolAvailabilityEntry,
  type ToolRole,
} from '@/core/tools/tool-types'

function roleFor(kind: ToolKind, media: MediaKind): ToolRole {
  const entry: ToolCatalogEntry = TOOL_CATALOG[kind]
  const roles = entry.roles
  const isVideo = media === 'video'

  const role = roles.find((candidate) => {
    return isVideoToolRole(candidate) === isVideo
  })

  if (!isNil(role)) {
    return role
  }

  const [fallback] = roles

  if (isNil(fallback)) {
    throw new Error(`tool ${kind} has no role`)
  }

  return fallback
}

export interface ToolBarRunParams {
  kind: ToolKind
  media: MediaKind
  source: ToolSource
  fromVersionId: string | null
  inputs: ToolInputs
  engine: (typeof TOOL_ENGINES)[number]
  tab?: GeneratorTab
  binding?: ToolBinding
  toolOptions?: Record<string, string | number>
}

/**
 * Custom tool sources carry their endpoint and model, so the server can bill them.
 */
export function sourceBinding(source: ToolAvailabilityEntry | null): ToolBinding | undefined {
  if (isNil(source) || source.engine !== 'custom') {
    return undefined
  }

  return {
    provider: 'custom',
    endpointId: source.endpointId,
    modelId: source.modelId,
    pricing: { mode: 'model', usd: 0 },
  }
}

/**
 * Create body for a prompt-bar tool run. It targets a new history item
 * and keeps the tool and its options for the picker trace.
 */
export function toolBarRunBody(params: ToolBarRunParams): ToolCreateBody {
  const { kind, media, source, fromVersionId, inputs, engine, binding, tab, toolOptions } = params
  const isRecord = isRecordSource(source)
  const destination = isRecord ? 'version' : 'new-item'
  const options: Record<string, string | number> = {}

  if (!isNil(tab)) {
    options.tab = tab
  }

  const role = roleFor(kind, media)

  if (role === 'unknown') {
    throw new Error(`Unsupported tool role for ${kind}`)
  }

  const parsedInputs = ToolInputsSchema.safeParse(inputs)

  if (!parsedInputs.success) {
    throw new Error(`Unsupported tool inputs for ${kind}`)
  }

  const body: ToolCreateBody = {
    role,
    engine,
    source: toolSourceForCreate(source),
    fromVersionId,
    inputs: parsedInputs.data,
    origin: { kind: 'tool', tool: kind, options },
    destination,
  }

  if (!isNil(binding)) {
    body.binding = toolBindingForCreate(binding)
  }

  if (!isNil(toolOptions) && !isEmpty(toolOptions)) {
    body.toolOptions = toolOptions
  }

  return body
}
