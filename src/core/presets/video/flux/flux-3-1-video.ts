import type { BillingModel } from '../../../pricing/types'
import { perSecondPricing } from '../../common/pricing'
import type { VideoPreset } from '../types'
import { FLUX_VIDEO_FAMILY } from './family'

// Black Forest Labs video model. Duration, resolutions, aspects, quality and
// first-frame-only support come from the model page at
// https://openrouter.ai/black-forest-labs/flux-3-1-video (read 2026-12-12).
// Rates come from the 2026-12-18 OpenRouter snapshot. Live SKU data wins when present.
const FLUX_BILLING = {
  kind: 'perSecond',
  outputBillable: 'output',
  outputUnit: 'second',
  criteria: {
    usesResolution: true,
    usesQuality: true,
    usesAudio: false,
    usesVideoInput: false,
  },
  referenceOutput: { billable: 'reference_output', when: 'image_reference' },
} satisfies BillingModel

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
          cents_per_second_output_low_720p: 10,
          cents_per_second_output_low_1080p: 20,
          cents_per_second_output_low_2k: 26,
          cents_per_second_output_low_4k: 39,
          cents_per_second_output_high_720p: 12,
          cents_per_second_output_high_1080p: 22,
          cents_per_second_output_high_2k: 28,
          cents_per_second_output_high_4k: 41,
          cents_per_second_reference_low_720p: 11,
          cents_per_second_reference_low_1080p: 21,
          cents_per_second_reference_low_2k: 28,
          cents_per_second_reference_low_4k: 42,
          cents_per_second_reference_high_720p: 13,
          cents_per_second_reference_high_1080p: 23,
          cents_per_second_reference_high_2k: 30,
          cents_per_second_reference_high_4k: 44,
        },
        // References bill higher than a text-only run.
        { referenceVideoFactor: 1, billing: FLUX_BILLING },
      ),
      transport: { image: 'base64', video: 'url', audio: 'auto' },
    },
  ],
}
