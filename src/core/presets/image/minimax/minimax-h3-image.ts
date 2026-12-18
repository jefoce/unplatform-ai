import type { ImageBillingModel } from '../../../pricing/types'
import { imageResolutionOptions, tokenPricing } from '../../common/options'
import type { ImagePreset } from '../types'
import { MINIMAX_FAMILY } from './family'

const MINIMAX_IMAGE_BILLING = {
  kind: 'imageTokens',
  outputBillable: 'output',
  outputUnit: 'token',
  outputTokens: {
    kind: 'constant',
    tokens: 4096,
    approximateReason: null,
  },
  inputText: {
    billable: 'input_text',
    unit: 'token',
    fixedTokens: 3913,
    isOptional: false,
    approximateReason: 'MiniMax H3 Image prompt tokens are an estimated 3913 per call',
  },
  inputImage: {
    billable: 'input_image',
    unit: 'token',
    tokens: 6667,
    isOptional: false,
    approximateReason: 'MiniMax H3 Image reference tokens are an estimated 6667 per image',
  },
} satisfies ImageBillingModel

export const MINIMAX_H3_IMAGE: ImagePreset = {
  ...MINIMAX_FAMILY,
  id: 'minimax-h3-image',
  title: 'MiniMax H3 Image',
  description: 'MiniMax image model from 1K to 4K with up to 16 references.',
  resolutions: imageResolutionOptions(['1K', '2K', '4K']),
  defaultResolution: '1K',
  aspectRatios: [
    '1:1',
    '1:2',
    '1:3',
    '2:1',
    '2:3',
    '3:1',
    '2.35:1',
    '3:2',
    '3:4',
    '4:3',
    '4:5',
    '5:2',
    '5:4',
    '5:7',
    '7:5',
    '9:16',
    '16:9',
    '9:19.5',
    '19.5:9',
    '9:20',
    '20:9',
    '9:21',
    '21:9',
    'auto',
  ],
  params: [...MINIMAX_FAMILY.params, 'resolution'],
  maxN: 10,
  referenceMax: 16,
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'minimax/minimax-h3-image',
      // $0.00003 per output token, $0.000001 image input, the live SKU.
      // A mask run sends a source and a padded guide. Record db3ef04e on
      // 2026-12-14 billed 0.0386 for 1120 output tokens plus two input images
      // (its usage counter reports 4096 tokens). Each input image is about
      // 2500 tokens, not the old flat 258.
      // Source: openrouter.ai model page, retrieved 2026-12-12 (live blocked in sandbox).
      pricing: tokenPricing({
        outputUsd: 0.0000038,
        inputImageUsd: 0.0000015,
        inputTextUsd: 0.0000023,
        outputTokenRules: [{ when: {}, tokens: 4096 }],
        referenceTokens: 6667,
        billing: MINIMAX_IMAGE_BILLING,
      }),
    },
  ],
}
