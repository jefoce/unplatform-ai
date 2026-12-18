import type { BillingModel } from '../../../pricing/types'
import { videoTokenPricing } from '../../common/pricing'
import type { VideoPreset } from '../types'
import { GEMINI_VIDEO_FAMILY } from './family'

// Google Gemini Omni video model. Audio is always on and up to 15 s, 360p to 4K.
// Rates come from the 2026-12-18 OpenRouter snapshot. The bare audio line is the
// 1080p price because the provider has no explicit 1080p key.
const GEMINI_BILLING = {
  kind: 'perSecond',
  outputBillable: 'output',
  outputUnit: 'second',
  criteria: {
    usesResolution: true,
    usesQuality: false,
    usesAudio: true,
    usesVideoInput: false,
  },
} satisfies BillingModel

const PRICING = videoTokenPricing({
  skuRules: [
    { when: { hasVideoInput: true }, key: 'video_tokens_with_video_input' },
    { when: { audio: true }, key: 'video_tokens' },
    { when: {}, key: 'video_tokens_without_audio' },
  ],
  fallback: {
    duration_seconds_with_audio: 0.104256,
    duration_seconds_with_audio_360p: 0.023172,
    duration_seconds_with_audio_720p: 0.069504,
    duration_seconds_with_audio_1080p: 0.104256,
    duration_seconds_with_audio_4k: 0.208512,
  },
  billing: GEMINI_BILLING,
  referenceVideoFactor: 1,
})

export const GEMINI_OMNI_12_FLASH: VideoPreset = {
  ...GEMINI_VIDEO_FAMILY,
  id: 'gemini-omni-1.2-flash',
  title: 'Gemini Omni 1.2 Flash',
  description: 'Google video model up to 15 s at 360p to 4K with native audio.',
  duration: { min: 3, max: 15, default: 5, options: [3, 5, 10, 15] },
  aspectRatios: ['16:9', '9:16'],
  defaultAspectRatio: '16:9',
  resolutions: ['360p', '720p', '1080p', '4K'],
  defaultResolution: '720p',
  refLabel: '{Kind} {n}',
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'google/gemini-omni-1.2-flash',
      pricing: PRICING,
      transport: { image: 'base64', video: 'url', audio: 'auto' },
    },
  ],
}
