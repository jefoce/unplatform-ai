import { perSecondPricing } from '../../common/pricing'
import type { VideoPreset } from '../types'
import { FLUX_VIDEO_FAMILY } from './family'

// Black Forest Labs video model. Duration, resolutions, aspects, quality and
// first-frame-only support come from the model page at
// https://openrouter.ai/black-forest-labs/flux-3-1-video (read 2026-12-12).
// Rates: $0.05/s (low, 720p) to $0.22/s (high, reference 4K).
// Values between those anchors are estimates. Live SKU data wins when present.
export const FLUX_31_VIDEO: VideoPreset = {
  ...FLUX_VIDEO_FAMILY,
  id: 'flux-3-1-video',
  title: 'FLUX 3.1 Video',
  description: 'Black Forest Labs video model from 5 to 20 s at 720p to 4K.',
  duration: { min: 5, max: 20, default: 5, options: [5, 10, 15, 20] },
  aspectRatios: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16', '2:1', '9:21'],
  defaultAspectRatio: '16:9',
  resolutions: ['720p', '1080p', '2K', '4K'],
  defaultResolution: '720p',
  qualities: ['low', 'high'],
  defaultQuality: 'high',
  frames: { start: true, end: false },
  seed: false,
  refLabel: '{Kind} {n}',
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'black-forest-labs/flux-3-1-video',
      pricing: perSecondPricing(
        {
          duration_seconds_720p: 0.05,
          duration_seconds_1080p: 0.09,
          duration_seconds_2K: 0.14,
          duration_seconds_4K: 0.22,
        },
        // References bill higher than a text-only run.
        { referenceVideoFactor: 1 },
      ),
      transport: { image: 'base64', video: 'url', audio: 'auto' },
    },
  ],
}
