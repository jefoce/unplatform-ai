import {
  GEMINI_RATIOS_WIDE,
  IMAGE_PROMPT_MAX_CHARS,
  IMAGE_REFERENCE_LIMITS,
} from '../../common/options'
import type { ImagePreset } from '../types'
import { MINIMAX_ERRORS } from './errors'

/**
 * Shared MiniMax image settings. A model file adds identity and pricing.
 */
export const MINIMAX_FAMILY = {
  family: 'minimax',
  icon: 'sparkles',
  aspectRatios: GEMINI_RATIOS_WIDE,
  defaultAspectRatio: '1:1',
  qualities: null,
  defaultQuality: null,
  backgrounds: null,
  defaultBackground: null,
  seed: false,
  promptMaxChars: IMAGE_PROMPT_MAX_CHARS,
  // "image 1" style, read 2026-12-12. No mask field, so a marked guide carries the areas.
  refLabel: 'image {n}',
  referenceLimits: IMAGE_REFERENCE_LIMITS,
  // Live supported_parameters read 2026-12-12.
  params: ['n', 'aspect_ratio', 'input_references'],
  // No native mask field. A marked guide image carries the areas.
  maskTransport: 'guide',
  errors: MINIMAX_ERRORS,
} as const satisfies Partial<ImagePreset>
