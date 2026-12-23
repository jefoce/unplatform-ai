import { VIDEO_REFERENCE_LIMITS, VIDEO_REFERENCES } from '../../common/video-limits'
import type { VideoFamily, VideoPreset } from '../types'
import { MINIMAX_VIDEO_ERRORS } from './errors'

const MINIMAX_VIDEO_FAMILY_ID: VideoFamily = 'minimax'

/**
 * Shared MiniMax video settings. A model file adds durations, sizes and pricing.
 */
export const MINIMAX_VIDEO_FAMILY = {
  family: MINIMAX_VIDEO_FAMILY_ID,
  icon: 'audio-lines',
  autoAspectWithFrames: false,
  promptOptional: false,
  qualities: null,
  defaultQuality: null,
  audio: { supported: true, default: true, canDisable: true },
  frames: { start: true, end: true },
  maxInputPlusOutputSec: null,
  references: VIDEO_REFERENCES,
  referenceLimits: VIDEO_REFERENCE_LIMITS,
  promptMaxChars: 5000,
  seed: true,
  errors: MINIMAX_VIDEO_ERRORS,
} as const satisfies Partial<VideoPreset>
