import { imagePricing, imageQualityOptions, imageResolutionOptions } from '../../common/options'
import type { ImagePreset } from '../types'
import { FLUX_FAMILY } from './family'

export const FLUX_31_IMAGE: ImagePreset = {
  ...FLUX_FAMILY,
  id: 'flux-3-1-image',
  title: 'FLUX 3.1 Image',
  description: 'Black Forest Labs image model from 1K to 4K with up to 10 references.',
  resolutions: imageResolutionOptions(['1K', '1.5K', '2K', '2.5K', '3.5K', '4K']),
  defaultResolution: '1K',
  qualities: imageQualityOptions(['low', 'high']),
  defaultQuality: 'high',
  params: [...FLUX_FAMILY.params, 'quality'],
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'black-forest-labs/flux-3-1-image',
      // Per-image tiers, read 2026-12-12 from the public images catalog.
      // Source: openrouter.ai model page, retrieved 2026-12-12 (live blocked in sandbox).
      // A mask run's five records billed 0.015 at 1K while every SKU output line
      // is flat at 0.010 and has no input or frame line. Refuse a low number.
      pricing: imagePricing({
        isMaskPriceUnknown: true,
        skuRules: [
          { when: { resolution: '768' }, key: 'output_image_768_image' },
          { when: { resolution: '1K' }, key: 'output_image_1k_image' },
          { when: { resolution: '1.5K' }, key: 'output_image_1.5k_image' },
          { when: { resolution: '2K' }, key: 'output_image_2k_image' },
          { when: { resolution: '4K' }, key: 'output_image_4k_image' },
        ],
        fallback: {
          output_image_768_image: 0.008,
          output_image_1k_image: 0.01,
          'output_image_1.5k_image': 0.012,
          output_image_2k_image: 0.016,
          output_image_4k_image: 0.04,
        },
      }),
    },
  ],
}
