import { videoTokenPricing } from '../../common/pricing'
import type { VideoPreset } from '../types'
import {
  SEEDANCE_BILLING,
  SEEDANCE_FAMILY,
  SEEDANCE_UNKNOWN_LIMITS,
  seedanceImageLimits,
} from './family'

const SIZES = {
  '480p': {
    '16:9': '854x480',
    '4:3': '752x560',
    '1:1': '640x640',
    '3:4': '560x752',
    '9:16': '480x854',
    '21:9': '992x432',
  },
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
} as const

const PRICING = videoTokenPricing({
  skuRules: [
    { when: { hasVideoInput: true }, key: 'video_tokens_with_video_input' },
    { when: { audio: true }, key: 'video_tokens' },
    { when: {}, key: 'video_tokens_without_audio' },
  ],
  fallback: {
    video_tokens: 0.0000107,
    video_tokens_1080p: 0.0000117,
    video_tokens_without_audio: 0.0000107,
    video_tokens_with_video_input: 0.0000064,
    video_tokens_1080p_with_video_input: 0.000007,
  },
  billing: SEEDANCE_BILLING,
  // Token count uses input plus output seconds. video_tokens_with_video_input is a
  // lower per-token rate, not a replacement for the input tokens, so the factor stays 1.
  // Unverified with a real key. Source: https://docs.byteplus.com/en/docs/byteplus_las/video_gen_enhanced
  referenceVideoFactor: 1,
})

export const SEEDANCE_25: VideoPreset = {
  ...SEEDANCE_FAMILY,
  id: 'seedance-2.5',
  title: 'Seedance 2.5',
  // Any integer 4-30. Source: https://docs.byteplus.com/en/docs/byteplus_las/video_gen_enhanced
  // OpenRouter supported_durations lists every integer in the range. Options are quick picks.
  duration: { min: 4, max: 30, default: 5, options: [4, 5, 8, 10, 15, 20, 30] },
  aspectRatios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
  defaultAspectRatio: '16:9',
  resolutions: ['480p', '720p', '1080p'],
  defaultResolution: '720p',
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
      modelId: 'bytedance/seedance-2.5',
      pricing: PRICING,
      transport: { image: 'base64', video: 'url', audio: 'auto' },
    },
  ],
}
