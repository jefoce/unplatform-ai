import { videoTokenPricing } from '../../common/pricing'
import type { VideoPreset } from '../types'
import { SEEDANCE_FAMILY, SEEDANCE_UNKNOWN_LIMITS, seedanceImageLimits } from './family'

// Faster Seedance 2.x tier. Pricing, durations and ratios use the values a
// reviewer recorded at https://openrouter.ai/bytedance/seedance-2.5-flash on
// 2026-12-12. Live SKU data replaces the fallback once the catalog reads.
const PRICING = videoTokenPricing({
  skuRules: [
    { when: { hasVideoInput: true }, key: 'video_tokens_with_video_input' },
    { when: { audio: true }, key: 'video_tokens' },
    { when: {}, key: 'video_tokens_without_audio' },
  ],
  fallback: {
    video_tokens: 0.000012,
    video_tokens_without_audio: 0.000012,
    video_tokens_with_video_input: 0.0000072,
  },
  referenceVideoFactor: 1,
})

export const SEEDANCE_25_FLASH: VideoPreset = {
  ...SEEDANCE_FAMILY,
  id: 'seedance-2.5-flash',
  title: 'Seedance 2.5 Flash',
  description: 'Fast ByteDance video model from 4 to 30 s at 480p or 720p.',
  duration: { min: 4, max: 30, default: 5, options: [4, 5, 8, 10, 15, 20, 30] },
  aspectRatios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
  defaultAspectRatio: '16:9',
  resolutions: ['480p', '720p'],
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
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'bytedance/seedance-2.5-flash',
      pricing: PRICING,
      transport: { image: 'base64', video: 'url', audio: 'auto' },
    },
  ],
}
