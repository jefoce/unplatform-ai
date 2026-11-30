import { isNil } from 'lodash-es'

import { isOneOf } from '../guards'
import type { ToolRole } from '../tools/tool-types'

export const MODEL_ROLES = [
  'upscale',
  'matting',
  'segment',
  'clean_up',
  'restore',
  'face_detect',
  'depth',
  'interpolate',
] as const

export type ModelRole = (typeof MODEL_ROLES)[number]

/**
 * Model roles that ship a built-in tool pack.
 */
const TOOL_MODEL_ROLES = ['upscale', 'matting', 'segment'] as const

export type ToolModelRole = (typeof TOOL_MODEL_ROLES)[number]

export const MODEL_TIERS = [
  'fast',
  'balanced',
  'anime',
  'quality',
  'faces',
  'denoise',
  'colorize',
] as const

export type ModelTier = (typeof MODEL_TIERS)[number]

/**
 * Tier ids each role accepts, in menu order.
 * A role with no tiers runs one model.
 */
export const MODEL_TIER_IDS_BY_ROLE: Record<ModelRole, readonly ModelTier[]> = {
  upscale: ['fast', 'quality', 'anime'],
  matting: ['fast', 'balanced', 'quality'],
  segment: ['fast', 'balanced'],
  clean_up: ['fast', 'quality'],
  restore: ['faces', 'denoise', 'colorize'],
  face_detect: [],
  depth: [],
  interpolate: [],
}

export const DEPTH_MODES = ['inverse', 'metric'] as const

export type DepthMode = (typeof DEPTH_MODES)[number]

export const MATTING_NORMALIZATIONS = ['half', 'imagenet'] as const

export type MattingNormalization = (typeof MATTING_NORMALIZATIONS)[number]

export const DEFAULT_MATTING_NORMALIZATION: MattingNormalization = 'half'

export const MATTING_FITS = ['stretch', 'letterbox'] as const

export type MattingFit = (typeof MATTING_FITS)[number]

export const DEFAULT_MATTING_FIT: MattingFit = 'stretch'

export const MATTING_KERNELS = ['cubic', 'lanczos3'] as const

export type MattingKernel = (typeof MATTING_KERNELS)[number]

export const DEFAULT_MATTING_KERNEL: MattingKernel = 'lanczos3'

export interface ModelLicense {
  id: string
  url: string
}

export const TOOL_ROLE_BY_MODEL_ROLE: Record<ModelRole, ToolRole | null> = {
  upscale: 'upscale',
  matting: 'remove_background',
  segment: 'segment',
  clean_up: null,
  restore: null,
  face_detect: null,
  depth: null,
  interpolate: 'smooth_motion',
}

export const DEFAULT_MODEL_ID_BY_ROLE: Record<ToolModelRole, string> = {
  upscale: 'realesr-x4v3',
  matting: 'u2net',
  segment: 'sam2-tiny',
}

/**
 * Ids written by earlier 0.6.0 builds, before the models were renamed.
 * Tool records and drafts saved by those builds resolve to the current id.
 */
const LEGACY_MODEL_IDS: Record<string, string> = {
  'realesr-general-x4v3': 'realesr-x4v3',
  'sam2.1-hiera-tiny': 'sam2-tiny',
}

export function resolveModelId(id: string): string {
  return LEGACY_MODEL_IDS[id] ?? id
}

const MODEL_ROLE_BY_TOOL_ROLE: Partial<Record<ToolRole, ToolModelRole>> = {
  upscale: 'upscale',
  upscale_video: 'upscale',
  remove_background: 'matting',
  remove_background_video: 'matting',
  segment: 'segment',
}

/**
 * Default model id for a tool role.
 * Null for roles without a built-in pack.
 */
export function defaultModelIdForToolRole(role: ToolRole): string | null {
  const modelRole = MODEL_ROLE_BY_TOOL_ROLE[role]

  if (isNil(modelRole) || !isOneOf(TOOL_MODEL_ROLES, modelRole)) {
    return null
  }

  return DEFAULT_MODEL_ID_BY_ROLE[modelRole]
}

export const MODEL_INSTALL_STATES = [
  'absent',
  'downloading',
  'verifying',
  'installed',
  'failed',
] as const

export type ModelInstallState = (typeof MODEL_INSTALL_STATES)[number]

export const MODEL_ERROR_KINDS = ['no-space', 'network', 'checksum', 'host', 'file'] as const

export type ModelErrorKind = (typeof MODEL_ERROR_KINDS)[number]

export interface ModelInstallView {
  id: string
  toolRole: ToolRole | null
  title: string
  tier: ModelTier | null
  floor: number
  license: ModelLicense
  state: ModelInstallState
  bytesOnDisk: number
  totalBytes: number
  error: string | null
  errorKind: ModelErrorKind | null
}

/**
 * A model folder left behind under an id no preset uses anymore.
 */
export interface OldModelFile {
  id: string
  bytes: number
}

export interface StorageSection {
  files: number
  bytes: number
}

export interface StorageCacheEntry {
  name: string
  files: number
  bytes: number
}

export interface StorageScan {
  models: StorageSection
  edits: StorageSection
  caches: StorageSection
  cacheEntries: StorageCacheEntry[]
}
