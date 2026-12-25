import type { UploadsById } from '../api/uploads'
import type { ModelStatus } from '../catalog'
import type { VideoPreset } from '../presets/video/types'
import { type RefSlot, slotLabel } from '../prompt-tokens'
import type { GenerationInput } from '../schemas/generation-record'
import { plural } from '../text'

interface MissingSlotIssue {
  type: 'missing-slot'
  slot: RefSlot
  attached: number
}

interface TextIssue {
  type: 'text'
  text: string
}

export type ValidationIssue = MissingSlotIssue | TextIssue

interface ImageValidationReasons {
  reference: string | null
  settings: string | null
  prompt: string | null
  references: string | null
  mentions: string | null
}

export interface ImageDraftDetails {
  settingsIssues: ValidationIssue[]
  issues: ValidationIssue[]
  warnings: ValidationIssue[]
  reasons: ImageValidationReasons
}

export interface ValidationResult {
  ok: boolean
  errors: string[]
  warnings: ValidationIssue[]
}

/** Errors and warnings from one validation rule group. */
export interface RuleResult {
  errors: string[]
  warnings: ValidationIssue[]
}

export interface ValidationContext {
  activeCount?: number

  /** Most active runs of this kind. Unset means the cloud limit. */
  activeMax?: number
  remoteConfigured?: boolean
  modelStatus: ModelStatus
  modelReason: string | null

  /**
   * Why the model cannot edit right now. Read only for an edit.
   */
  editReason?: string | null
}

export interface ValidateFramesParams {
  input: GenerationInput
  uploads: UploadsById
  preset: VideoPreset
}

export interface ValidateWithContextParams extends ValidateFramesParams {
  ctx: ValidationContext
}

function attachedText(issue: MissingSlotIssue): string {
  if (issue.slot.kind === 'audio') {
    return `${String(issue.attached)} audio`
  }

  return plural(issue.attached, issue.slot.kind)
}

/**
 * Exact display text for a warning.
 */
export function issueText(issue: ValidationIssue): string {
  if (issue.type === 'text') {
    return issue.text
  }

  return `@${slotLabel(issue.slot)} is not attached (${attachedText(issue)})`
}
