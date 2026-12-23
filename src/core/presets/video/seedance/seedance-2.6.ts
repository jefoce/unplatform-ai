import { videoTokenPricing } from '../../common/pricing'
import type { VideoPreset } from '../types'
import {
  SEEDANCE_BILLING,
  SEEDANCE_FAMILY,
  SEEDANCE_UNKNOWN_LIMITS,
  seedanceImageLimits,
} from './family'

const SIZES = {
  '720p': {
    '16:9': '1280x720',
    '4:3': '1112x834',
    '1:1': '960x960',
    '3:4': '834x1112',
    '9:16': '720x1280',
    '21:9': '1470x630',
  },
  '1080p': {
    '16:9': '1920x1080',
    '4:3': '1440x1080',
    '1:1': '1080x1080',
    '3:4': '1080x1440',
    '9:16': '1080x1920',
    '21:9': '2520x1080',
  },
  '4K': {
    '16:9': '3840x2160',
    '4:3': '2880x2160',
    '1:1': '2160x2160',
    '3:4': '2160x2880',
    '9:16': '2160x3840',
    '21:9': '5040x2160',
  },
} as const

const PRICING = videoTokenPricing({
  fallback: {
    video_tokens: 0.0000117,
    video_tokens_1080p: 0.0000128,
    video_tokens_1080p_with_video_input: 0.0000077,
    video_tokens_4k: 0.0000052,
    video_tokens_4k_with_video_input: 0.0000032,
    video_tokens_with_video_input: 0.000007,
    video_tokens_without_audio: 0.0000117,
  },
  billing: SEEDANCE_BILLING,
  // Token count uses input plus output seconds. video_tokens_with_video_input is a
  // lower per-token rate, not a replacement for the input tokens, so the factor stays 1.
  referenceVideoFactor: 1,
})

export const SEEDANCE_26: VideoPreset = {
  ...SEEDANCE_FAMILY,
  id: 'seedance-2.6',
  title: 'Seedance 2.6',
  duration: { min: 4, max: 30, default: 5, options: [4, 5, 8, 10, 15, 20, 30] },
  aspectRatios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
  defaultAspectRatio: '16:9',
  resolutions: ['720p', '1080p', '4K'],
  defaultResolution: '720p',
  // The snapshot publishes no reference counts, so they follow Seedance 2.5.
  references: {
    image: 30,
    video: 10,
    audio: 10,
    videoTotalSec: 30,
    audioTotalSec: 30,
    videoMinSec: 2,
    audioMinSec: 2,
    audioNeedsVisual: true,
  },
  referenceLimits: {
    image: seedanceImageLimits([
      'jpg',
      'jpeg',
      'png',
      'webp',
      'bmp',
      'tif',
      'tiff',
      'gif',
      'heic',
      'heif',
    ]),
    ...SEEDANCE_UNKNOWN_LIMITS,
  },
  maxInputPlusOutputSec: null,
  refLabel: '@{Kind} {n}',
  outputSizes: SIZES,
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'bytedance/seedance-2.6',
      pricing: PRICING,
      transport: { image: 'base64', video: 'url', audio: 'auto' },
    },
  ],
}
