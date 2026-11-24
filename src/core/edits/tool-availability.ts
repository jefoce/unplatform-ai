import type { EditStack } from '../schemas/edit-stack'

export const TOOL_KINDS = [
  'upscale',
  'remove_background',
  'clean_up',
  'restore',
  'blur_background',
  'smooth_motion',
  'mask',
] as const

export type ToolKind = (typeof TOOL_KINDS)[number]

export interface ToolAvailabilityState {
  enabled: boolean
  reason: string | null
}

export type ToolAvailability = Record<ToolKind, ToolAvailabilityState>

interface ToolAvailabilityParams {
  stack: EditStack
  versionId: string | null
  isVideo: boolean
}

/**
 * Tool state for one edit version.
 * Not implemented yet, the tools menu reads it once the panels land.
 */
export function toolAvailability(params: ToolAvailabilityParams): ToolAvailability {
  throw new Error(`toolAvailability is not implemented for ${params.versionId ?? 'the record'}`)
}
