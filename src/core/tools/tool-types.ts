import { isNil, isString } from 'lodash-es'
import { z } from 'zod'

import { CUSTOM_IMAGE_MAX_WAIT_MS, CUSTOM_VIDEO_MAX_WAIT_MS } from '../constants'
import { isOneOf } from '../guards'
import type { MediaKind } from '../media/media-types'
import type { ModelTier } from '../models/model-constants'
import { builtinModelName } from '../models/model-names'
import type { UpaiModel } from '../protocol/upai'
import type { UpaiRestoreLabel, UpaiToolOption } from '../protocol/upai-tools'
import type { ToolSizeTable } from './tool-size-table'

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
  'depth_map',
  'depth_map_video',
  'restore_video',
] as const

export type ToolRole = (typeof TOOL_ROLES)[number] | 'unknown'

export const TOOL_ENGINES = ['builtin', 'custom'] as const

export type ToolEngine = (typeof TOOL_ENGINES)[number] | 'unknown'

export const TOOL_STATUSES = [
  'queued',
  'running',
  'waiting',
  'downloading',
  'saving',
  'completed',
  'failed',
  'cancelled',
  'cancel_unconfirmed',
] as const

export type ToolStatus = (typeof TOOL_STATUSES)[number] | 'unknown'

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
 * A run still in progress. A completed run with any outcome is finished.
 */
export function isRunActive(status: ToolStatus): boolean {
  return isOneOf(TOOL_ACTIVE_STATUSES, status)
}

/**
 * True when a record still carries a paid or uncertain run that blocks deletion.
 * cancel_unconfirmed is not active, so it never starts again, but it still blocks deletion.
 */
export function blocksToolDeletion(status: ToolStatus): boolean {
  return isRunActive(status) || status === 'cancel_unconfirmed'
}

/**
 * Statuses the engine can still abort.
 * A download keeps running so its output lands complete.
 */
export const TOOL_CANCELLABLE_STATUSES = ['queued', 'running', 'waiting', 'saving'] as const

/**
 * Reason a run interrupted by a quit carries. The UI reads it to say the run stopped.
 */
export const TOOL_APP_CLOSED_REASON = 'app-closed'

/**
 * Reason a run the user stopped carries, so it never reads as a queue or app cancel.
 */
export const TOOL_USER_REASON = 'user'

/**
 * Reason a run carries when its source record or version was deleted.
 */
export const TOOL_SOURCE_DELETED_REASON = 'source-deleted'

const TOOL_CANCELLED_REASONS = [
  TOOL_USER_REASON,
  TOOL_APP_CLOSED_REASON,
  TOOL_SOURCE_DELETED_REASON,
] as const

export type ToolCancelledReason = (typeof TOOL_CANCELLED_REASONS)[number]

/**
 * Reason carried by an abort signal, or the user reason when it has none.
 */
export function toolCancelledReasonOf(reason: unknown): ToolCancelledReason {
  const isKnown = isOneOf(TOOL_CANCELLED_REASONS, reason)
  const value = isKnown ? reason : TOOL_USER_REASON

  return value
}

/**
 * Text shown when a run stopped because the app closed.
 */
export const TOOL_STOPPED_MESSAGE = 'Stopped when the app closed.'

/**
 * Text shown when a run stopped because its source went away.
 */
export const TOOL_SOURCE_DELETED_MESSAGE = 'Stopped because its source was deleted.'

/**
 * Text shown when a cancel was not acknowledged and the record is still kept.
 */
export const TOOL_CANCEL_UNCONFIRMED_MESSAGE = 'Cancel not confirmed yet. Tool and files kept.'

export const TOOL_OUTPUT_ROLES = ['primary', 'mask'] as const

/**
 * Non-error end states a tool reports to the panel.
 * Restore uses them when a run adds no version.
 */
export const TOOL_RECORD_OUTCOMES = ['restored', 'no-faces'] as const

export type ToolRecordOutcome = (typeof TOOL_RECORD_OUTCOMES)[number]

/**
 * Capability an endpoint advertises in its health payload.
 * It gates the custom tool catalog.
 */
export const TOOL_FEATURES = ['tools.v1', 'tools.v2'] as const

/**
 * New tool roles and `tool_options` appear only in the v2 feature.
 */
export const TOOL_V2_FEATURE = 'tools.v2'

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

function missingModelId(error: string | null | undefined): string | null {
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

const ToolMissingModelSchema = z
  .object({
    id: z.string(),
    title: z.string(),
    bytes: z.number(),
  })
  .loose()

export type ToolMissingModel = z.infer<typeof ToolMissingModelSchema>

const ModelMissingBodySchema = z
  .object({
    code: z.literal(TOOL_MODEL_MISSING_ERROR),
    models: z.array(ToolMissingModelSchema),
  })
  .loose()

export type ModelMissingBody = z.infer<typeof ModelMissingBodySchema>

const LowMemoryBodySchema = z
  .object({
    code: z.literal('low_memory'),
    requiredMb: z.number(),
    availableMb: z.number(),
    totalMb: z.number(),
  })
  .loose()

export const ToolErrorBodySchema = z.union([ModelMissingBodySchema, LowMemoryBodySchema])

export type ToolErrorBody = z.infer<typeof ToolErrorBodySchema>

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
  readonly body: z.infer<typeof LowMemoryBodySchema>

  constructor(params: LowMemoryParams) {
    const { requiredMb, availableMb, totalMb } = params

    super(
      `Not enough memory: ${String(requiredMb)} MB needed, ${String(availableMb)} MB available.`,
    )

    this.name = 'LowMemoryError'
    this.requiredMb = requiredMb
    this.availableMb = availableMb
    this.totalMb = totalMb
    this.body = { code: this.code, requiredMb, availableMb, totalMb }
  }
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
    if (isModelMissingError(error)) {
      return missingModelText(missingModelId(error))
    }

    return error
  }

  if (error.code === TOOL_MODEL_MISSING_ERROR) {
    const [first] = error.models

    return missingModelText(first?.id ?? null)
  }

  return `Not enough memory: ${String(error.requiredMb)} MB needed, ${String(error.availableMb)} MB available.`
}

function missingModelText(id: string | null): string {
  if (isNil(id) || id === '') {
    return 'Missing model'
  }

  return `Missing model: ${builtinModelName(id)}`
}

/**
 * Every model id a typed model_missing error names.
 * An old string error yields the one id it carries.
 */
export function missingModelIdsOf(error: string | ToolErrorBody | null | undefined): string[] {
  if (isNil(error)) {
    return []
  }

  if (isString(error)) {
    const id = missingModelId(error)

    if (isNil(id)) {
      return []
    }

    return [id]
  }

  if (error.code !== TOOL_MODEL_MISSING_ERROR) {
    return []
  }

  return error.models.map((model) => {
    return model.id
  })
}

/**
 * Protocol tool roles that map onto an app role.
 * `matting` is the legacy alias of `remove_background`.
 * `interpolate` is the pack name for the Smooth motion role.
 */
const PROTOCOL_TOOL_ROLES: Record<string, ToolRole> = {
  upscale: 'upscale',
  remove_background: 'remove_background',
  matting: 'remove_background',
  segment: 'segment',
  clean_up: 'clean_up',
  restore: 'restore',
  blur_background: 'blur_background',
  interpolate: 'smooth_motion',
}

const VIDEO_ROLE_OF: Partial<Record<ToolRole, ToolRole>> = {
  upscale: 'upscale_video',
  remove_background: 'remove_background_video',
  depth_map: 'depth_map_video',
  restore: 'restore_video',
}

/**
 * Video role for an image role, or null when the role has no video variant.
 */
export function videoVariantOf(role: ToolRole): ToolRole | null {
  return VIDEO_ROLE_OF[role] ?? null
}

/**
 * True when the role edits video instead of a still image.
 */
export function isVideoToolRole(role: ToolRole): boolean {
  return role === 'smooth_motion' || Object.values(VIDEO_ROLE_OF).includes(role)
}

/**
 * Longest wait for one tool run of this role.
 * Video runs get the video bound, every other role the image bound.
 */
export function toolMaxWaitMs(role: ToolRole): number {
  if (isVideoToolRole(role)) {
    return CUSTOM_VIDEO_MAX_WAIT_MS
  }

  return CUSTOM_IMAGE_MAX_WAIT_MS
}

/**
 * Protocol roles that only exist from `tools.v2`.
 */
const V2_ONLY_PROTOCOL_ROLES = ['remove_background', 'restore', 'blur_background', 'interpolate']

function protocolToolRole(role: string | undefined): ToolRole | null {
  if (isNil(role) || !Object.hasOwn(PROTOCOL_TOOL_ROLES, role)) {
    return null
  }

  return PROTOCOL_TOOL_ROLES[role] ?? null
}

export function toolRoleFromProtocol(role: string | undefined, isV2: boolean): ToolRole | null {
  if (!isV2 && !isNil(role) && V2_ONLY_PROTOCOL_ROLES.includes(role)) {
    return null
  }

  return protocolToolRole(role)
}

/**
 * App role for a protocol role, whatever tools version the endpoint advertises.
 */
export function toolRoleForModel(model: UpaiModel): ToolRole | null {
  return protocolToolRole(model.role)
}

/**
 * True when a model carries a tool role, regardless of the tools version.
 */
export function isToolModel(model: UpaiModel): boolean {
  return !isNil(toolRoleForModel(model))
}

export interface ToolAvailabilityEntry {
  role: ToolRole
  engine: ToolEngine
  endpointId: string | null
  badge?: string | null
  modelId: string
  title: string
  kind: MediaKind
  maskMax: number
  priceUsd: number | null
  tier: ModelTier | null
  installed: boolean
  outdated: boolean
  minFreeMemoryMb: number | null
  sizeBytes: number | null
  toolOptions: UpaiToolOption[]
  sizeTable?: ToolSizeTable | null
  restore: UpaiRestoreLabel | null
  fps: number | null
  reason?: string | null
}
