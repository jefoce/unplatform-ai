import { perSecondPricing } from '../../common/pricing'
import type { VideoPreset } from '../types'
import { FLUX_VIDEO_FAMILY } from './family'

// Black Forest Labs video model. Pricing, durations and ratios use the values a
// reviewer recorded at https://openrouter.ai/black-forest-labs/flux-3-1-video on
// 2026-12-12. Live SKU data replaces the fallback once the catalog is read.
export const FLUX_31_VIDEO: VideoPreset = {
  ...FLUX_VIDEO_FAMILY,
  id: 'flux-3-1-video',
  title: 'FLUX 3.1 Video',
  description: 'Black Forest Labs video model from 2 to 30 s with start-frame input.',
  duration: { min: 2, max: 30, default: 5 },
  aspectRatios: ['16:9', '4:3', '1:1', '3:4', '9:16', '21:9'],
  defaultAspectRatio: '16:9',
  resolutions: ['480p', '720p', '1080p'],
  defaultResolution: '720p',
  refLabel: '{Kind} {n}',
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'black-forest-labs/flux-3-1-video',
      pricing: perSecondPricing({
        duration_seconds_480p: 0.1,
        duration_seconds_720p: 0.12,
        duration_seconds_1080p: 0.16,
      }),
      transport: { image: 'base64', video: 'url', audio: 'auto' },
    },
  ],
}
