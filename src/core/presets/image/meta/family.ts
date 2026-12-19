import { IMAGE_PROMPT_MAX_CHARS, IMAGE_REFERENCE_LIMITS } from '../../common/options'
import type { ImageAspectChoice, ImageFamily, ImagePreset } from '../types'
import { META_ERRORS } from './errors'

const META_FAMILY_ID: ImageFamily = 'meta'

/**
 * Muse Image 2 ratios from the 2026-12-18 snapshot, in live order.
 */
export const META_IMAGE_RATIOS: readonly ImageAspectChoice[] = [
  '1:1',
  '1:2',
  '1:3',
  '1:4',
  '1:8',
  '2:1',
  '2:3',
  '3:1',
  '2.35:1',
  '3:2',
  '3:4',
  '4:1',
  '4:3',
  '4:5',
  '5:2',
  '5:4',
  '5:7',
  '7:5',
  '8:1',
  '9:16',
  '16:9',
  '9:19.5',
  '19.5:9',
  '9:20',
  '20:9',
  '9:21',
  '21:9',
]

/**
 * Shared Meta image settings. A model file adds identity and pricing.
 */
export const META_FAMILY = {
  family: META_FAMILY_ID,
  icon: 'sparkles',
  aspectRatios: META_IMAGE_RATIOS,
  defaultAspectRatio: '1:1',
  resolutions: null,
  defaultResolution: null,
  qualities: null,
  defaultQuality: null,
  backgrounds: null,
  defaultBackground: null,
  seed: false,
  params: ['n', 'aspect_ratio', 'input_references'],
  maxN: 10,
  referenceMax: 10,
  referenceLimits: IMAGE_REFERENCE_LIMITS,
  promptMaxChars: IMAGE_PROMPT_MAX_CHARS,
  // "image 1" style, matching every built-in image preset.
  refLabel: 'image {n}',
  // No native mask field. A marked guide image carries the areas.
  maskTransport: 'guide',
  errors: META_ERRORS,
} as const satisfies Partial<ImagePreset>
