import type { BillingModel } from '../../../pricing/types'
import { perSecondPricing } from '../../common/pricing'
import { VIDEO_REFERENCE_LIMITS, VIDEO_REFERENCES } from '../../common/video-limits'
import type { PresetReferences, VideoPreset } from '../types'
import { MINIMAX_VIDEO_FAMILY } from './family'

// MiniMax Hailuo 3 Max from the 2026-12-18 OpenRouter snapshot: 480p and 768p,
// 5-15 s, start and end frames, generate_audio false with no output audio param,
// no seed, and text plus image inputs only. The bare duration_seconds key is
// the 768p rate, also spelled out by duration_seconds_768p.
const MINIMAX_MAX_BILLING = {
  kind: 'perSecond',
  outputBillable: 'output',
  outputUnit: 'second',
  criteria: {
    usesResolution: true,
    usesQuality: false,
    usesAudio: false,
    usesVideoInput: false,
  },
} satisfies BillingModel

// The snapshot publishes no reference image cap, so this keeps the sibling
// MiniMax H3 image limit of 10 and disables video and audio references.
const MINIMAX_MAX_REFERENCES = {
  ...VIDEO_REFERENCES,
  video: 0,
  audio: 0,
  videoTotalSec: 0,
  audioTotalSec: 0,
} as const satisfies PresetReferences

const SIZES = {
  '480p': {
    '21:9': '1120x480',
    '16:9': '854x480',
    '4:3': '640x480',
    '1:1': '480x480',
    '3:4': '480x640',
    '9:16': '480x854',
  },
  '768p': {
    '21:9': '1792x768',
    '16:9': '1366x768',
    '4:3': '1024x768',
    '1:1': '768x768',
    '3:4': '768x1024',
    '9:16': '768x1366',
  },
} as const

export const MINIMAX_H3_MAX: VideoPreset = {
  ...MINIMAX_VIDEO_FAMILY,
  id: 'minimax-h3-max',
  title: 'MiniMax H3 Max',
  description: 'MiniMax video model from 5 to 15 s at 480p or 768p, without audio.',
  duration: { min: 5, max: 15, default: 5, options: [5, 10, 15] },
  aspectRatios: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'],
  defaultAspectRatio: '16:9',
  resolutions: ['480p', '768p'],
  defaultResolution: '768p',
  audio: { supported: false, default: false, canDisable: false },
  frames: { start: true, end: true },
  references: MINIMAX_MAX_REFERENCES,
  referenceLimits: VIDEO_REFERENCE_LIMITS,
  seed: false,
  refLabel: '{Kind} {n}',
  outputSizes: SIZES,
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'minimax/hailuo-3-max',
      pricing: perSecondPricing(
        {
          duration_seconds: 0.08,
          duration_seconds_480p: 0.05,
          duration_seconds_768p: 0.08,
        },
        // MiniMax bills the requested duration with no separate floor.
        { minBillableSec: 0, billing: MINIMAX_MAX_BILLING },
      ),
      transport: { image: 'base64', video: 'url', audio: 'url' },
    },
  ],
}
