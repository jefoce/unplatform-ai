import { isNil, pick } from 'lodash-es'

import type { ToolCreateBody } from '@/core/api/tools'
import type { MediaKind } from '@/core/media/media-types'
import type { GeneratorTab } from '@/core/schemas/generation-record'
import { isRecordSource, type ToolBinding, type ToolSource } from '@/core/schemas/tool-record'
import { TOOL_CATALOG, type ToolCatalogEntry } from '@/core/tools/tool-catalog'
import { type ToolInputs, ToolInputSchemaByRole, ToolInputsSchema } from '@/core/tools/tool-inputs'
import type { ToolKind } from '@/core/tools/tool-kind'
import {
  isVideoToolRole,
  type TOOL_ENGINES,
  type ToolAvailabilityEntry,
  type ToolRole,
} from '@/core/tools/tool-types'

const TOOL_INPUT_DEFAULTS: Record<ToolKind, ToolInputs | null> = {
  upscale: { scale: 2 },
  remove_background: { edge: 'soft' },
  clean_up: null,
  restore: { kind: 'faces' },
  blur_background: { strength: 50 },
  smooth_motion: { mode: '2x' },
  depth_map: { invert: false, detail: 'standard' },
  mask: null,
}

/**
 * Inputs a bar run starts with before the tool panel changes them.
 * Clean up and Mask need an editor and have none.
 */
export function defaultToolInputs(kind: ToolKind): ToolInputs | null {
  return TOOL_INPUT_DEFAULTS[kind]
}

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
}

/**
 * Finds the input schema that already accepts the stored inputs, so the patch
 * allowlist comes from the tool schema instead of the keys currently stored.
 */
function inputSchemaFor(inputs: ToolInputs) {
  for (const schema of Object.values(ToolInputSchemaByRole)) {
    if (schema.safeParse(inputs).success) {
      return schema
    }
  }

  return null
}

/**
 * Replaces tool inputs with a validated patch. Keys the tool does not take,
 * such as a mask on upscale, are dropped before the patch is applied.
 */
export function withToolInputs(inputs: ToolInputs, patch: Record<string, unknown>): ToolInputs {
  const schema = inputSchemaFor(inputs)

  if (isNil(schema)) {
    return inputs
  }

  const known = pick(patch, Object.keys(schema.shape))
  const parsed = schema.safeParse({ ...inputs, ...known })

  if (!parsed.success) {
    return inputs
  }

  return parsed.data
}

/**
 * Adds the picked tool model to the inputs. Unknown values keep the defaults.
 */
export function toolInputsWithSource(
  inputs: ToolInputs,
  source: ToolAvailabilityEntry | null,
): ToolInputs {
  if (isNil(source)) {
    return inputs
  }

  const parsed = ToolInputsSchema.safeParse({ ...inputs, modelId: source.modelId })

  if (!parsed.success) {
    return inputs
  }

  return parsed.data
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
  const { kind, media, source, fromVersionId, inputs, engine, binding, tab } = params
  const isRecord = isRecordSource(source)
  const destination = isRecord ? 'version' : 'new-item'
  const options: Record<string, string | number> = {}

  if (!isNil(tab)) {
    options.tab = tab
  }

  const body: ToolCreateBody = {
    role: roleFor(kind, media),
    engine,
    source,
    fromVersionId,
    inputs,
    origin: { kind: 'tool', tool: kind, options },
    destination,
  }

  if (!isNil(binding)) {
    body.binding = binding
  }

  return body
}
