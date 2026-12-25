import type { MediaKind, MediaKindCounts } from '../../media/media-types'
import type { Rule } from '../../provider-errors/types'
import type { ProviderBinding } from '../common/binding'
import type { PresetIcon } from '../common/icon'
import type { LocalOptions } from '../common/local-options'
import type { OutputSizes } from '../common/output-sizes'
import type { PresetReferenceLimits } from '../common/reference-limits'
import type { VideoEdit } from './edit'

export const RESOLUTIONS = ['360p', '480p', '720p', '768p', '1080p', '2K', '4K'] as const
export type Resolution = (typeof RESOLUTIONS)[number]

export const VIDEO_QUALITIES = ['low', 'high'] as const
export type VideoQuality = (typeof VIDEO_QUALITIES)[number] | 'unknown'

export const ASPECT_RATIOS = [
  '21:9',
  '16:9',
  '3:2',
  '4:3',
  '1:1',
  '3:4',
  '2:3',
  '9:16',
  '9:21',
] as const

export type AspectRatio = (typeof ASPECT_RATIOS)[number]

/** Any aspect string a custom endpoint offers, plus the static list. */
export type AspectChoice = string

export const VIDEO_FAMILIES = [
  'wan',
  'seedance',
  'flux',
  'gemini',
  'minimax',
  'meta',
  'runway',
  'custom',
] as const

export type VideoFamily = (typeof VIDEO_FAMILIES)[number]

export interface PresetDuration {
  min: number
  max: number
  default: number
  step?: number
  options?: readonly number[]

  /** The workflow sets the length itself, so there is nothing to choose. */
  isFixed?: boolean
}

interface PresetAudio {
  supported: boolean
  default: boolean
  canDisable: boolean
}

export interface PresetFrames {
  start: boolean
  end: boolean
  startRequired?: boolean
  endRequired?: boolean

  /** Takes one audio track together with frames. No OpenRouter model does: frames win there. */
  audio?: boolean
}

export interface PresetReferences extends MediaKindCounts {
  videoTotalSec: number
  audioTotalSec: number
  videoMinSec?: number
  videoMaxSec?: number
  audioMinSec?: number
  audioMaxSec?: number
  audioNeedsVisual?: boolean
}

export interface VideoPreset {
  id: string
  title: string
  family: VideoFamily
  description?: string
  workflowName?: string | null

  /** Key the picker maps to a lucide icon. */
  icon: PresetIcon
  duration: PresetDuration

  aspectRatios: readonly string[]
  defaultAspectRatio: string
  autoAspectWithFrames: boolean

  /** False until a real run proves the model accepts an empty prompt. */
  promptOptional: boolean
  resolutions: readonly string[]
  defaultResolution: string
  qualities: readonly VideoQuality[] | null
  defaultQuality: VideoQuality | null
  audio: PresetAudio
  frames: PresetFrames
  references: PresetReferences
  referencesRequired?: MediaKindCounts
  referenceLimits?: PresetReferenceLimits
  maxInputPlusOutputSec: number | null
  promptMaxChars: number
  seed: boolean
  refLabel: string
  refLabels?: Partial<Record<MediaKind, string>>
  outputSizes?: OutputSizes

  /** LoRAs and saved mixes of a model on this Mac. */
  local?: LocalOptions

  /**
   * Set when the model can edit an uploaded clip.
   */
  edit?: VideoEdit

  /**
   * The model only edits, so Frames and References never offer it.
   */
  isEditOnly?: boolean
  bindings: readonly [ProviderBinding, ...ProviderBinding[]]
  errors: readonly Rule[]

  /**
   * Hidden from the picker and from new defaults. History still resolves it.
   */
  deprecated?: boolean

  /**
   * Same-kind id that replaces a deprecated preset.
   */
  replacedBy?: string
}
