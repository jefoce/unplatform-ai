import { imageResolutionOptions, tokenPricing } from '../../common/options'
import type { ImagePreset } from '../types'
import { MINIMAX_FAMILY } from './family'

export const MINIMAX_H3_IMAGE: ImagePreset = {
  ...MINIMAX_FAMILY,
  id: 'minimax-h3-image',
  title: 'MiniMax H3 Image',
  description: 'MiniMax image model at 1K or 2K with up to 9 references.',
  resolutions: imageResolutionOptions(['1K', '2K']),
  defaultResolution: '1K',
  params: [...MINIMAX_FAMILY.params, 'resolution'],
  maxN: 1,
  referenceMax: 9,
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'minimax/minimax-h3-image',
      // $0.00003 per output token, $0.000001 image input, read 2026-12-12.
      // Token counts are estimates, no usage data yet.
      // Source: openrouter.ai model page, retrieved 2026-12-12 (live blocked in sandbox).
      pricing: tokenPricing({
        outputUsd: 0.00003,
        inputImageUsd: 0.000001,
        outputTokenRules: [
          { when: { resolution: '2K' }, tokens: 1680 },
          { when: {}, tokens: 1120 },
        ],
        referenceTokens: 258,
      }),
    },
  ],
}
