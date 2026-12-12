import { perSecondPricing } from '../../common/pricing'
import type { VideoPreset } from '../types'
import { GEMINI_VIDEO_FAMILY } from './family'

// Google Gemini Omni video model. Pricing, durations and ratios use the values a
// reviewer recorded at https://openrouter.ai/google/gemini-omni-1.2-flash on
// 2026-12-12. Live SKU data replaces the fallback once the catalog is read.
export const GEMINI_OMNI_12_FLASH: VideoPreset = {
  ...GEMINI_VIDEO_FAMILY,
  id: 'gemini-omni-1.2-flash',
  title: 'Gemini Omni 1.2 Flash',
  description: 'Google video model with a start frame and 720p or 1080p output.',
  duration: { min: 2, max: 30, default: 5 },
  aspectRatios: ['16:9', '9:16', '1:1', '4:3', '3:4'],
  defaultAspectRatio: '16:9',
  resolutions: ['720p', '1080p'],
  defaultResolution: '720p',
  refLabel: '{Kind} {n}',
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'google/gemini-omni-1.2-flash',
      pricing: perSecondPricing({
        duration_seconds_720p: 0.1,
        duration_seconds_1080p: 0.14,
      }),
      transport: { image: 'base64', video: 'url', audio: 'auto' },
    },
  ],
}
