import { isNil, isString } from 'lodash-es'
import { z } from 'zod'

import type { MediaKind } from '../media/media-types'
import { BUILTIN_MODELS } from '../models/builtin-models'
import type { ModelTier } from '../models/model-types'
import type { UpaiRestoreLabel, UpaiToolOption } from '../protocol/upai-tools'
import type { ProviderKindId } from '../providers/types'

export const TOOL_ROLES = [
  'upscale',
  'remove_background',
  'segment',
  'mask_apply',
  'inpaint',
  'upscale_video',
  'remove_background_video',
  'clean_up',
  'restore',
  'blur_background',
  'smooth_motion',
] as const

export type ToolRole = (typeof TOOL_ROLES)[number]

export const TOOL_ENGINES = ['builtin', 'custom'] as const

type ToolEngine = (typeof TOOL_ENGINES)[number]

export const TOOL_STATUSES = [
  'queued',
  'running',
  'waiting',
  'downloading',
  'saving',
  'completed',
  'failed',
  'cancelled',
] as const

export type ToolStatus = (typeof TOOL_STATUSES)[number]

/**
 * Statuses a record still runs in.
 * Terminal records never start again.
 */
export const TOOL_ACTIVE_STATUSES = [
  'queued',
  'running',
  'waiting',
  'downloading',
  'saving',
] as const

/**
 * Statuses the engine can still abort.
 * A download keeps running so its output lands complete.
 */
export const TOOL_CANCELLABLE_STATUSES = ['queued', 'running', 'waiting', 'saving'] as const

export const TOOL_OUTPUT_ROLES = ['primary', 'mask'] as const

/**
 * Non-error end states a tool reports to the panel.
 * Restore uses them when a run adds no version.
 */
export const TOOL_RECORD_OUTCOMES = ['restored', 'no-faces'] as const

/**
 * Capability an endpoint advertises in its health payload.
 * It gates the custom tool catalog.
 */
export const TOOL_FEATURES = ['tools.v1', 'tools.v2'] as const

/**
 * Endpoint capability required for video tools that stream ranged uploads.
 */
export const TOOL_RANGE_FEATURE = 'range.v1'

/**
 * Record error when the tool pack is not installed.
 */
export const TOOL_MODEL_MISSING_ERROR = 'model_missing'

/**
 * Record error that names the model the tool needed.
 */
export function modelMissingError(modelId: string): string {
  return `${TOOL_MODEL_MISSING_ERROR}:${modelId}`
}

export function missingModelId(error: string | null | undefined): string | null {
  if (error?.startsWith(`${TOOL_MODEL_MISSING_ERROR}:`) !== true) {
    return null
  }

  return error.slice(TOOL_MODEL_MISSING_ERROR.length + 1)
}

export function isModelMissingError(error: string | null | undefined): boolean {
  if (error === TOOL_MODEL_MISSING_ERROR) {
    return true
  }

  return error?.startsWith(`${TOOL_MODEL_MISSING_ERROR}:`) === true
}

export const ToolMissingModelSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    bytes: z.number(),
  })
  .loose()

export type ToolMissingModel = z.infer<typeof ToolMissingModelSchema>

export const ModelMissingBodySchema = z
  .object({
    code: z.literal(TOOL_MODEL_MISSING_ERROR),
    models: z.array(ToolMissingModelSchema),
  })
  .loose()

export type ModelMissingBody = z.infer<typeof ModelMissingBodySchema>

export const LowMemoryBodySchema = z
  .object({
    code: z.literal('low_memory'),
    requiredMb: z.number(),
    availableMb: z.number(),
    totalMb: z.number(),
  })
  .loose()

export type LowMemoryBody = z.infer<typeof LowMemoryBodySchema>

export const ToolErrorBodySchema = z.union([ModelMissingBodySchema, LowMemoryBodySchema])

export type ToolErrorBody = z.infer<typeof ToolErrorBodySchema>

/**
 * One missing model entry from the built-in manifest.
 * Ids absent from the manifest still produce a usable entry.
 */
export function missingModelEntry(modelId: string): ToolMissingModel {
  const model = BUILTIN_MODELS.find((entry) => {
    return entry.id === modelId
  })

  return {
    id: modelId,
    title: model?.id ?? modelId,
    bytes: model?.archiveBytes ?? 0,
  }
}

/**
 * Error raised when a tool pack is not installed.
 * Routes return its body as 409 and the runner stores it on the record.
 */
export class ModelMissingError extends Error {
  readonly code = TOOL_MODEL_MISSING_ERROR
  readonly models: ToolMissingModel[]

  constructor(modelIds: readonly string[]) {
    const models = modelIds.map((id) => {
      return missingModelEntry(id)
    })

    super(
      models
        .map((model) => {
          return modelMissingError(model.id)
        })
        .join(', '),
    )

    this.name = 'ModelMissingError'
    this.models = models
  }

  get body(): ModelMissingBody {
    return { code: this.code, models: this.models }
  }
}

interface LowMemoryParams {
  requiredMb: number
  availableMb: number
  totalMb: number
}

/**
 * Error raised when the machine lacks the memory a tool needs.
 */
export class LowMemoryError extends Error {
  readonly code = 'low_memory'
  readonly requiredMb: number
  readonly availableMb: number
  readonly totalMb: number

  constructor(params: LowMemoryParams) {
    const { requiredMb, availableMb, totalMb } = params

    super(
      `Not enough memory: ${String(requiredMb)} MB needed, ${String(availableMb)} MB available.`,
    )

    this.name = 'LowMemoryError'
    this.requiredMb = requiredMb
    this.availableMb = availableMb
    this.totalMb = totalMb
  }

  get body(): LowMemoryBody {
    return {
      code: this.code,
      requiredMb: this.requiredMb,
      availableMb: this.availableMb,
      totalMb: this.totalMb,
    }
  }
}

/**
 * Typed body for a caught tool error, or null for an unrelated error.
 */
export function toolErrorBody(error: unknown): ToolErrorBody | null {
  if (error instanceof ModelMissingError || error instanceof LowMemoryError) {
    return error.body
  }

  return null
}

/**
 * Plain text for a stored tool error.
 * Old records hold a string, new ones hold a typed body.
 */
export function toolErrorText(error: string | ToolErrorBody | null | undefined): string {
  if (isNil(error)) {
    return ''
  }

  if (isString(error)) {
    return error
  }

  if (error.code === TOOL_MODEL_MISSING_ERROR) {
    const [first] = error.models

    if (isNil(first)) {
      return TOOL_MODEL_MISSING_ERROR
    }

    return modelMissingError(first.id)
  }

  return `Not enough memory: ${String(error.requiredMb)} MB needed, ${String(error.availableMb)} MB available.`
}

/**
 * Protocol tool roles that map onto an app role.
 * `interpolate` is the pack name for the Smooth motion role.
 */
const PROTOCOL_TOOL_ROLES: Record<string, ToolRole> = {
  upscale: 'upscale',
  matting: 'remove_background',
  segment: 'segment',
  clean_up: 'clean_up',
  restore: 'restore',
  blur_background: 'blur_background',
  interpolate: 'smooth_motion',
}

export function toolRoleFromProtocol(role: string | undefined): ToolRole | null {
  if (isNil(role) || !Object.hasOwn(PROTOCOL_TOOL_ROLES, role)) {
    return null
  }

  return PROTOCOL_TOOL_ROLES[role] ?? null
}

export interface ToolAvailabilityEntry {
  role: ToolRole
  engine: ToolEngine
  provider: ProviderKindId | null
  endpointId: string | null
  modelId: string
  title: string
  kind: MediaKind
  maskMax: number
  tier: ModelTier | null
  installed: boolean
  minFreeMemoryMb: number | null
  sizeBytes: number | null
  toolOptions: UpaiToolOption[]
  restore: UpaiRestoreLabel | null
  fps: number | null
}
