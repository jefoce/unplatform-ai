import type { MaskTransport } from '../../mask/transport'
import type { MediaKind, MediaKindCounts } from '../../media/media-types'
import type { MaskCapabilityTool } from '../../protocol/upai-masks'
import type { Rule } from '../../provider-errors/types'
import type { BindingBase } from '../common/binding'
import type { PresetIcon } from '../common/icon'
import type { LocalOptions } from '../common/local-options'
import type { OutputSizes } from '../common/output-sizes'
import type { PresetReferenceLimits } from '../common/reference-limits'

export const IMAGE_RESOLUTIONS = [
  '512',
  '768',
  '1K',
  '1.5K',
  '2K',
  '2.5K',
  '3.5K',
  '4K',
  '8K',
] as const

export type ImageResolution = (typeof IMAGE_RESOLUTIONS)[number]

export const IMAGE_ASPECT_RATIOS = [
  '21:9',
  '2:1',
  '16:9',
  '3:2',
  '7:5',
  '4:3',
  '5:4',
  '1:1',
  '4:5',
  '3:4',
  '5:7',
  '2:3',
  '9:16',
  '1:2',
  '9:21',
  '1:8',
  '8:1',
  '1:4',
  '4:1',
  '9:19.5',
  '19.5:9',
  '9:20',
  '20:9',
  '1:3',
  '3:1',
  '2.35:1',
  '5:2',
] as const

export type ImageAspectRatio = (typeof IMAGE_ASPECT_RATIOS)[number]

/**
 * Any aspect string a custom endpoint offers, plus the static list.
 */
export type ImageAspectChoice = string

export const IMAGE_QUALITIES = ['auto', 'low', 'medium', 'high', 'xhigh', 'max'] as const
export type ImageQuality = (typeof IMAGE_QUALITIES)[number] | 'unknown'

export const IMAGE_BACKGROUNDS = ['auto', 'opaque', 'transparent'] as const
export type ImageBackground = (typeof IMAGE_BACKGROUNDS)[number] | 'unknown'

export const IMAGE_COMPLEXITIES = ['low', 'medium', 'high'] as const
export type ImageComplexity = (typeof IMAGE_COMPLEXITIES)[number] | 'unknown'

export const IMAGE_FAMILIES = [
  'gemini',
  'openai',
  'seedream',
  'flux',
  'minimax',
  'meta',
  'custom',
] as const

export type ImageFamily = (typeof IMAGE_FAMILIES)[number]

export const IMAGE_PARAMS = [
  'n',
  'aspect_ratio',
  'resolution',
  'quality',
  'background',
  'complexity',
  'seed',
  'input_references',
] as const

export type ImageParam = (typeof IMAGE_PARAMS)[number]

/**
 * One control option. `value` is sent to the API, `label` is shown.
 */
export interface ImageOption<T extends string> {
  value: T
  label: string
}

export interface ImagePreset {
  id: string
  title: string
  family: ImageFamily
  description: string
  workflowName?: string | null

  /**
   * Picker icon, from the existing preset icon set.
   */
  icon: PresetIcon

  /**
   * null hides the control.
   */
  resolutions: readonly ImageOption<string>[] | null
  defaultResolution: string | null
  aspectRatios: readonly string[]
  defaultAspectRatio: string
  outputSizes?: OutputSizes

  /**
   * LoRAs and saved mixes of a model on this Mac.
   */
  local?: LocalOptions

  /**
   * Real output when the provider default is `auto`. Square for GPT Image.
   */
  autoAspectRatio?: ImageAspectRatio
  qualities: readonly ImageOption<ImageQuality>[] | null
  defaultQuality: ImageQuality | null
  backgrounds: readonly ImageOption<ImageBackground>[] | null
  defaultBackground: ImageBackground | null

  /**
   * Planning effort chips. null hides the control and never sends the field.
   */
  complexities?: readonly ImageOption<ImageComplexity>[] | null

  /**
   * Request fields this model accepts. Others are never sent.
   */
  params: readonly ImageParam[]

  /**
   * Native n the provider accepts in one call.
   */
  maxN: number
  referenceMax: number
  referenceLimits?: PresetReferenceLimits
  referencesRequired?: MediaKindCounts

  /**
   * Custom models that accept masks. Zero or absent means no mask generation.
   */
  maskMax?: number

  /**
   * Custom mask models that accept one prompt per mask area.
   */
  maskPrompts?: boolean

  /**
   * Mask editor tools the model accepts. Absent means every tool.
   */
  maskTools?: readonly MaskCapabilityTool[]

  /**
   * API presets that carry masks natively. Absent means the guide transport.
   */
  maskTransport?: MaskTransport
  seed: boolean
  promptMaxChars: number

  /**
   * False until a real run proves the model accepts an empty prompt.
   */
  promptOptional?: boolean

  /**
   * Model-facing label for a reference. `{n}` is the slot number.
   */
  refLabel: string
  refLabels?: Partial<Record<MediaKind, string>>
  bindings: readonly [BindingBase, ...BindingBase[]]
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
