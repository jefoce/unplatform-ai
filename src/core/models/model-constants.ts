export const MODEL_ROLES = [
  'upscale',
  'matting',
  'segment',
  'clean_up',
  'restore',
  'face_detect',
  'depth',
  'interpolate',
  'speech',
  'separate',
  'lip_sync',
  'text_to_speech',
] as const

export type ModelRole = (typeof MODEL_ROLES)[number]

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
  interpolate: ['balanced'],
  speech: [],
  separate: [],
  lip_sync: [],
  text_to_speech: [],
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

const SPDX_LICENSE_IDS = ['MIT', 'Apache-2.0', 'BSD-3-Clause', 'CC-BY-4.0'] as const

/**
 * Maps an older lower-case license id to its exact SPDX case.
 * Unknown ids pass through unchanged.
 */
export function normalizeLicenseId(id: string): string {
  const match = SPDX_LICENSE_IDS.find((candidate) => {
    return candidate.toLowerCase() === id.toLowerCase()
  })

  return match ?? id
}

export interface ModelLicense {
  id: string
  url: string
}

/**
 * Non-commercial terms a pack carries and the links to its full texts.
 */
export interface ModelLicenseNotice {
  text: string
  links: readonly string[]
}
