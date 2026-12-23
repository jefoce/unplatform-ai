import { VIDEO_REFERENCE_LIMITS, VIDEO_REFERENCES } from '../../common/video-limits'
import type { PresetReferences, VideoFamily, VideoPreset } from '../types'
import { META_VIDEO_ERRORS } from './errors'

const META_VIDEO_FAMILY_ID: VideoFamily = 'meta'

/**
 * Image cap comes from the model page. Video and audio counts are not in the
 * snapshot, so each gets one slot with the Wan duration limits.
 */
const META_VIDEO_REFERENCES = {
  ...VIDEO_REFERENCES,
  image: 20,
  video: 1,
  audio: 1,
} as const satisfies PresetReferences

/**
 * Shared Meta video settings. A model file adds durations, sizes and pricing.
 */
export const META_VIDEO_FAMILY = {
  family: META_VIDEO_FAMILY_ID,
  icon: 'sparkles',
  autoAspectWithFrames: false,
  promptOptional: false,
  qualities: null,
  defaultQuality: null,
  audio: { supported: true, default: true, canDisable: false },
  frames: { start: false, end: false },
  maxInputPlusOutputSec: null,
  references: META_VIDEO_REFERENCES,
  referenceLimits: VIDEO_REFERENCE_LIMITS,
  promptMaxChars: 5000,
  seed: false,
  errors: META_VIDEO_ERRORS,
} as const satisfies Partial<VideoPreset>
