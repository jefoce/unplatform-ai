import type { ImageBillingModel } from '../../../pricing/types'
import { imagePricing } from '../../common/options'
import type { ImagePreset } from '../types'
import { META_FAMILY } from './family'

// Flat per-image output line from the 2026-12-19 snapshot. References carry no
// input_image line, so they are free. The snapshot size flag has no values or
// pricing effect, so it stays unexposed.
const MUSE_IMAGE_BILLING = {
  kind: 'imagePerImage',
  outputBillable: 'output',
  outputUnit: 'image',
  criteria: {
    usesResolution: false,
    usesQuality: false,
    usesAudio: false,
    usesVideoInput: false,
  },
  qualityByResolution: {},
  referenceImages: null,
} satisfies ImageBillingModel

export const MUSE_IMAGE_2: ImagePreset = {
  ...META_FAMILY,
  id: 'muse-image-2',
  title: 'Muse Image 2',
  description:
    'Meta image model with 8 resolutions, 25 aspect ratios, up to 10 images and 10 references.',
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'meta/muse-image-2',
      pricing: imagePricing({
        billing: MUSE_IMAGE_BILLING,
        fallback: {
          output_image_base_image: 0.01,
        },
      }),
    },
  ],
}
