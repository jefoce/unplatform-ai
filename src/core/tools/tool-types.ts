import { isNil } from 'lodash-es'

import type { MediaKind } from '../media/media-types'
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
export const TOOL_ACTIVE_STATUSES = ['queued', 'running', 'saving'] as const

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

export const TOOL_FEATURE = TOOL_FEATURES[0]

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

/**
 * Protocol tool roles that map onto an app role.
 * `interpolate` is the pack name for the Smooth motion role.
 */
export const PROTOCOL_TOOL_ROLES: Record<string, ToolRole> = {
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
