import { tokenPricing } from '../../common/options'
import type { ImagePreset } from '../types'
import {
  GPT_IMAGE_2_OUTPUT_PLAN,
  GPT_IMAGE_2_OUTPUT_TOKEN_RULES,
  gptBilling,
  OPENAI_BACKGROUNDS_2,
  OPENAI_FAMILY,
  OPENAI_QUALITIES_2,
} from './family'

export const GPT_IMAGE_2: ImagePreset = {
  ...OPENAI_FAMILY,
  id: 'gpt-image-2',
  title: 'GPT Image 2',
  description: 'OpenAI image model with four quality levels and up to 10 images per call.',
  deprecated: true,
  replacedBy: 'gpt-image-2.6-sunburst',
  qualities: OPENAI_QUALITIES_2,
  backgrounds: OPENAI_BACKGROUNDS_2,
  params: ['n', 'aspect_ratio', 'quality', 'background', 'input_references'],
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'openai/gpt-image-2',
      // $0.00003 output, $0.000008 image input and $0.000005 text input per token,
      // live endpoints read 2026-10-29. Output tokens follow the quality table,
      // 1024 reference tokens is an estimate.
      pricing: tokenPricing({
        outputUsd: 0.00003,
        inputImageUsd: 0.000008,
        inputTextUsd: 0.000005,
        outputTokenRules: GPT_IMAGE_2_OUTPUT_TOKEN_RULES,
        referenceTokens: 1024,
        billing: gptBilling({
          outputTokens: GPT_IMAGE_2_OUTPUT_PLAN,
          referenceTokens: 1024,
          referenceApproximateReason:
            'GPT Image reference token count is an estimated 1024 tokens per image',
        }),
      }),
    },
  ],
}
