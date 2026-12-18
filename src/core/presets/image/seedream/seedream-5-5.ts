import { imagePricing, imageResolutionOptions } from '../../common/options'
import type { ImagePreset } from '../types'
import { SEEDREAM_BACKGROUNDS, SEEDREAM_FAMILY } from './family'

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
      // $0.05 at 1K and $0.1 for the high-resolution 2K variant, $0.003 per reference image.
      // Source: openrouter.ai model page, retrieved 2026-12-12 (live blocked in sandbox).
      pricing: imagePricing({
        skuRules: [
          { when: { resolution: '2K' }, key: 'output_image_high_resolution_image' },
          { when: {}, key: 'output_image_base_image' },
        ],
        fallback: {
          output_image_base_image: 0.05,
          output_image_high_resolution_image: 0.1,
          input_image_base_image: 0.003,
        },
      }),
    },
  ],
}
