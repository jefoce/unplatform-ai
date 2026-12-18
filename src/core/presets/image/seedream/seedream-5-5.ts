import { imagePricing, imageResolutionOptions } from '../../common/options'
import type { ImagePreset } from '../types'
import { SEEDREAM_BACKGROUNDS, SEEDREAM_FAMILY, seedreamBilling } from './family'

export const SEEDREAM_55: ImagePreset = {
  ...SEEDREAM_FAMILY,
  id: 'seedream-5-5',
  title: 'Seedream 5.5',
  description: 'ByteDance image model from 1K to 2K with up to 10 references.',
  resolutions: imageResolutionOptions(['1K', '1.5K', '2K']),
  defaultResolution: '1K',
  maxN: 1,
  referenceMax: 10,
  backgrounds: SEEDREAM_BACKGROUNDS,
  defaultBackground: 'auto',
  seed: false,
  params: ['n', 'aspect_ratio', 'resolution', 'background', 'input_references'],
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'bytedance-seed/seedream-5-5',
      // Snapshot 2026-12-18: 1K base $0.02, 1.5K high $0.035, 2K ultra $0.079,
      // input image $0.008.
      pricing: imagePricing({
        skuRules: [
          { when: { resolution: '2K' }, key: 'output_image_ultra_high_resolution_image' },
          { when: { resolution: '1.5K' }, key: 'output_image_high_resolution_image' },
          { when: {}, key: 'output_image_base_image' },
        ],
        fallback: {
          output_image_base_image: 0.02,
          output_image_high_resolution_image: 0.035,
          output_image_ultra_high_resolution_image: 0.079,
          input_image_base_image: 0.008,
        },
        billing: seedreamBilling({
          qualityByResolution: { '1.5K': 'high', '2K': 'ultra' },
        }),
      }),
    },
  ],
}
