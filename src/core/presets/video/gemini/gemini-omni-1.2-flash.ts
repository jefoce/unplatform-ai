import { videoTokenPricing } from '../../common/pricing'
import type { VideoPreset } from '../types'
import { GEMINI_VIDEO_FAMILY } from './family'

// Google Gemini Omni video model. Tokens and output range come from the model
// page at https://openrouter.ai/google/gemini-omni-1.2-flash (read 2026-12-12):
// $1.50/M input and $9/M output tokens, up to 15 s, 360p to 4K, native audio.
// The token count per pixel-second is an estimate calibrated to $9/M output.
const PRICING = videoTokenPricing({
  skuRules: [
    { when: { hasVideoInput: true }, key: 'video_tokens_with_video_input' },
    { when: { audio: true }, key: 'video_tokens' },
    { when: {}, key: 'video_tokens_without_audio' },
  ],
  fallback: {
    video_tokens: 0.000009,
    video_tokens_without_audio: 0.000009,
    video_tokens_with_video_input: 0.000009,
  },
  referenceVideoFactor: 1,
})

export const GEMINI_OMNI_12_FLASH: VideoPreset = {
  ...GEMINI_VIDEO_FAMILY,
  id: 'gemini-omni-1.2-flash',
  title: 'Gemini Omni 1.2 Flash',
  description: 'Google video model up to 15 s at 360p to 4K with native audio.',
  duration: { min: 2, max: 15, default: 5, options: [5, 10, 15] },
  aspectRatios: ['16:9', '9:16'],
  defaultAspectRatio: '16:9',
  resolutions: ['360p', '480p', '720p', '1080p', '2K', '4K'],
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
