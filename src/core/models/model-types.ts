import { isNil } from 'lodash-es'

import { isOneOf } from '../guards'
import type { ToolRole } from '../tools/tool-types'
import {
  type ModelLicense,
  type ModelLicenseNotice,
  type ModelRole,
  type ModelTier,
} from './model-constants'

/**
 * Model roles that ship a built-in tool pack.
 */
const TOOL_MODEL_ROLES = ['upscale', 'matting', 'segment', 'depth'] as const

export type ToolModelRole = (typeof TOOL_MODEL_ROLES)[number]

/**
 * Display labels for the model tiers.
 */
const MODEL_TIER_LABELS: Record<ModelTier, string> = {
  fast: 'Fast',
  balanced: 'Balanced',
  anime: 'Anime',
  quality: 'Quality',
  faces: 'Faces',
  denoise: 'Denoise',
  colorize: 'Colorize',
}

export function modelTierLabel(tier: ModelTier | null): string | null {
  if (isNil(tier)) {
    return null
  }

  return MODEL_TIER_LABELS[tier]
}

export const TOOL_ROLE_BY_MODEL_ROLE: Record<ModelRole, ToolRole | null> = {
  upscale: 'upscale',
  matting: 'remove_background',
  segment: 'segment',
  clean_up: null,
  restore: null,
  face_detect: null,
  depth: 'depth_map',
  interpolate: 'smooth_motion',
  // Captions and split sound live in the timeline and are not tools of their own.
  speech: null,
  separate: null,
  lip_sync: null,
  text_to_speech: null,
}

/** Model behind the captions of the timeline. */
export const SPEECH_MODEL_ID = 'parakeet-tdt-v3'

export const DEFAULT_MODEL_ID_BY_ROLE: Record<ToolModelRole, string> = {
  upscale: 'realesr-x4v3',
  matting: 'u2net',
  segment: 'sam2-tiny',
  depth: 'depth-anything-3-small',
}

const MODEL_ROLE_BY_TOOL_ROLE: Partial<Record<ToolRole, ToolModelRole>> = {
  upscale: 'upscale',
  upscale_video: 'upscale',
  remove_background: 'matting',
  remove_background_video: 'matting',
  segment: 'segment',
  depth_map: 'depth',
  depth_map_video: 'depth',
}

/**
 * Default model id for a tool role.
 * Null for roles without a built-in pack.
 */
export function defaultModelIdForToolRole(role: ToolRole): string | null {
  if (role === 'unknown') {
    return null
  }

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
  'outdated',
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
  licenseNotice: ModelLicenseNotice | null
  state: ModelInstallState
  bytesOnDisk: number
  totalBytes: number
  error: string | null
  errorKind: ModelErrorKind | null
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
  engines: StorageSection
  cacheEntries: StorageCacheEntry[]
  unreadableRecords: number
  unreadableImages: number
  unreadableVideos: number
  unreadableTools: number
  unreadableUploads: number
  unreadableEditStacks: number
}
