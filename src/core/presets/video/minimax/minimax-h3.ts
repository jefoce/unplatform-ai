import type { BillingModel } from '../../../pricing/types'
import { perSecondPricing } from '../../common/pricing'
import type { VideoPreset } from '../types'
import { MINIMAX_VIDEO_FAMILY } from './family'

const MINIMAX_BILLING = {
  kind: 'perSecond',
  outputBillable: 'output',
  outputUnit: 'second',
  criteria: {
    usesResolution: true,
    usesQuality: false,
    usesAudio: false,
    usesVideoInput: false,
  },
  referenceImages: { billable: 'reference_image', unit: 'image' },
} satisfies BillingModel

// MiniMax Hailuo 3. Title is the product name, not the slug. Pricing, durations
// and ratios use the values a reviewer recorded at
// https://openrouter.ai/minimax/hailuo-3 on 2026-12-12. The provider pack has a
// custom "MiniMax H3" too. The provider badge and the custom.<endpoint> prefix
// keep the two apart. Live SKU data replaces the fallback once the catalog reads.
export const MINIMAX_H3: VideoPreset = {
  ...MINIMAX_VIDEO_FAMILY,
  id: 'minimax-h3',
  title: 'MiniMax H3',
  description: 'MiniMax video model from 5 to 15 s at 2K.',
  duration: { min: 5, max: 15, default: 5, options: [5, 10, 15] },
  aspectRatios: ['21:9', '16:9', '9:16', '1:1', '4:3', '3:4'],
  defaultAspectRatio: '16:9',
  resolutions: ['2K'],
  defaultResolution: '2K',
  seed: false,
  refLabel: '{Kind} {n}',
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'minimax/hailuo-3',
      pricing: perSecondPricing(
        {
          duration_seconds: 0.13,
          reference_images: 0.04,
        },
        // MiniMax bills the requested duration from 2 s, with no 5 s floor.
        { minBillableSec: 0, billing: MINIMAX_BILLING },
      ),
      transport: { image: 'base64', video: 'url', audio: 'url' },
    },
  ],
}
