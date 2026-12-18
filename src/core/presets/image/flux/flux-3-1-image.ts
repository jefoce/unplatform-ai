import type { ImageBillingModel } from '../../../pricing/types'
import { imagePricing, imageQualityOptions, imageResolutionOptions } from '../../common/options'
import type { ImagePreset } from '../types'
import { FLUX_FAMILY } from './family'

const FLUX_31_BILLING = {
  kind: 'imagePerImage',
  outputBillable: 'output',
  outputUnit: 'image',
  criteria: {
    usesResolution: true,
    usesQuality: true,
    usesAudio: false,
    usesVideoInput: false,
  },
  qualityByResolution: {},
  referenceImages: null,
} satisfies ImageBillingModel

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
      // Per-image tiers from the 2026-12-18 OpenRouter snapshot. Mask runs bill
      // differently (0.015 at 1K in recorded charges), so they stay on the learned
      // mask path instead of using an output line.
      pricing: imagePricing({
        isMaskPriceUnknown: true,
        billing: FLUX_31_BILLING,
        skuRules: [
          { when: { resolution: '1K', quality: 'high' }, key: 'output_image_high_1k_image' },
          { when: { resolution: '1K', quality: 'low' }, key: 'output_image_low_1k_image' },
          { when: { resolution: '1.5K', quality: 'high' }, key: 'output_image_high_1.5k_image' },
          { when: { resolution: '1.5K', quality: 'low' }, key: 'output_image_low_1.5k_image' },
          { when: { resolution: '2K', quality: 'high' }, key: 'output_image_high_2k_image' },
          { when: { resolution: '2K', quality: 'low' }, key: 'output_image_low_2k_image' },
          { when: { resolution: '2.5K', quality: 'high' }, key: 'output_image_high_2.5k_image' },
          { when: { resolution: '2.5K', quality: 'low' }, key: 'output_image_low_2.5k_image' },
          { when: { resolution: '3.5K', quality: 'high' }, key: 'output_image_high_3.5k_image' },
          { when: { resolution: '3.5K', quality: 'low' }, key: 'output_image_low_3.5k_image' },
          { when: { resolution: '4K', quality: 'high' }, key: 'output_image_high_4k_image' },
          { when: { resolution: '4K', quality: 'low' }, key: 'output_image_low_4k_image' },
        ],
        fallback: {
          output_image_low_1k_image: 0.01125,
          'output_image_low_1.5k_image': 0.018,
          output_image_low_2k_image: 0.03,
          'output_image_low_2.5k_image': 0.0495,
          'output_image_low_3.5k_image': 0.06675,
          output_image_low_4k_image: 0.0825,
          output_image_high_1k_image: 0.0225,
          'output_image_high_1.5k_image': 0.0315,
          output_image_high_2k_image: 0.045,
          'output_image_high_2.5k_image': 0.0975,
          'output_image_high_3.5k_image': 0.15225,
          output_image_high_4k_image: 0.21,
        },
      }),
    },
  ],
}
