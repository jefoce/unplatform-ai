import { VIDEO_REFERENCE_LIMITS, VIDEO_REFERENCES } from '../../common/video-limits'
import type { VideoFamily, VideoPreset } from '../types'
import { GEMINI_VIDEO_ERRORS } from './errors'

const GEMINI_VIDEO_FAMILY_ID: VideoFamily = 'gemini'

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
  references: VIDEO_REFERENCES,
  referenceLimits: VIDEO_REFERENCE_LIMITS,
  promptMaxChars: 5000,
  seed: true,
  errors: GEMINI_VIDEO_ERRORS,
} as const satisfies Partial<VideoPreset>
