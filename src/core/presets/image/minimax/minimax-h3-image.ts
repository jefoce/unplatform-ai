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
    tokens: 4987,
    isOptional: false,
    approximateReason: 'MiniMax H3 Image reference tokens are an estimated 4987 per image',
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
      // $0.0000038 per output token, $0.0000015 per image token and
      // $0.0000023 per text token, the live SKU.
      // Fit of four real charges: 1K 1:1 plain 0.0244, 2K 1:1 plain
      // 0.0222, 1K 1:1 +1 ref 0.0346, 2K 9:16 +2 refs 0.03825.
      // Fixed 4096 output and 3913 text tokens. Least squares on the two
      // reference charges gives 4987 reference tokens (~0.00748 each).
      // Source: openrouter.ai model page, retrieved 2026-12-12 (live blocked in sandbox).
      pricing: tokenPricing({
        outputUsd: 0.0000038,
        inputImageUsd: 0.0000015,
        inputTextUsd: 0.0000023,
        outputTokenRules: [{ when: {}, tokens: 4096 }],
        referenceTokens: 4987,
        billing: MINIMAX_IMAGE_BILLING,
      }),
    },
  ],
}
