import { VIDEO_REFERENCE_LIMITS, VIDEO_REFERENCES } from '../../common/video-limits'
import type { PresetReferences, VideoFamily, VideoPreset } from '../types'
import { GEMINI_VIDEO_ERRORS } from './errors'

const GEMINI_VIDEO_FAMILY_ID: VideoFamily = 'gemini'

/**
 * Live catalog input modalities are text, image and video, with no audio.
 */
const GEMINI_VIDEO_REFERENCES = {
  ...VIDEO_REFERENCES,
  audio: 0,
} as const satisfies PresetReferences

/**
 * Shared Gemini video settings. A model file adds durations, sizes and pricing.
 */
export const GEMINI_VIDEO_FAMILY = {
  family: GEMINI_VIDEO_FAMILY_ID,
  icon: 'sparkles',
  autoAspectWithFrames: false,
  promptOptional: false,
  qualities: null,
  defaultQuality: null,
  audio: { supported: true, default: true, canDisable: false },
  frames: { start: true, end: true },
  maxInputPlusOutputSec: null,
  references: GEMINI_VIDEO_REFERENCES,
  referenceLimits: VIDEO_REFERENCE_LIMITS,
  promptMaxChars: 5000,
  seed: true,
  errors: GEMINI_VIDEO_ERRORS,
} as const satisfies Partial<VideoPreset>
