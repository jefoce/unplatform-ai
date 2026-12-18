import { tokenPricing } from '../../common/options'
import type { ImagePreset } from '../types'
import {
  GPT_IMAGE_25_OUTPUT_TOKEN_RULES,
  GPT_IMAGE_26_OUTPUT_PLAN,
  GPT_IMAGE_26_REFERENCE_TOKENS,
  gptBilling,
  OPENAI_BACKGROUNDS_25,
  OPENAI_FAMILY,
  OPENAI_QUALITIES_25,
} from './family'

export const GPT_IMAGE_26_SUNBURST: ImagePreset = {
  ...OPENAI_FAMILY,
  id: 'gpt-image-2.6-sunburst',
  title: 'GPT Image 2.6 Sunburst',
  description: 'OpenAI image model with quality, background and up to 10 images per call.',
  qualities: OPENAI_QUALITIES_25,
  backgrounds: OPENAI_BACKGROUNDS_25,
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'openai/gpt-image-2.6-sunburst',
      // $0.00003 output, $0.000008 image input and $0.000005 text input per token,
      // released 2026-11-04. Output tokens reuse the 2.5 table as a dated estimate.
      // Reference tokens use the measured 2.6 family count.
      // Complexity planning tokens may add cost (unverified).
      pricing: tokenPricing({
        outputUsd: 0.00003,
        inputImageUsd: 0.000008,
        inputTextUsd: 0.000005,
        outputTokenRules: GPT_IMAGE_25_OUTPUT_TOKEN_RULES,
        referenceTokens: GPT_IMAGE_26_REFERENCE_TOKENS,
        billing: gptBilling({
          outputTokens: GPT_IMAGE_26_OUTPUT_PLAN,
          referenceTokens: GPT_IMAGE_26_REFERENCE_TOKENS,
          referenceApproximateReason: null,
        }),
      }),
    },
  ],
}
