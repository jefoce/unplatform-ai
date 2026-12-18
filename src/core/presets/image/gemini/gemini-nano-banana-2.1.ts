import {
  IMAGE_PROMPT_MAX_CHARS,
  IMAGE_REFERENCE_LIMITS,
  imageResolutionOptions,
  tokenPricing,
} from '../../common/options'
import type { ImagePreset } from '../types'
import { GEMINI_FAMILY, GEMINI_NANO_BANANA_OUTPUT_TOKEN_RULES, geminiBilling } from './family'

export const GEMINI_NANO_BANANA_21: ImagePreset = {
  ...GEMINI_FAMILY,
  id: 'gemini-nano-banana-2.1',
  title: 'Nano Banana 2.1',
  description: 'Gemini image model with 1K to 4K output and up to 14 references.',
  resolutions: imageResolutionOptions(['1K', '2K', '4K']),
  defaultResolution: '1K',
  params: [...GEMINI_FAMILY.params, 'resolution'],
  maxN: 1,
  referenceMax: 14,
  referenceLimits: IMAGE_REFERENCE_LIMITS,
  promptMaxChars: IMAGE_PROMPT_MAX_CHARS,
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'google/gemini-nano-banana-2.1',
      // $0.00003 output, $0.000002 image input and $0.000001 text input per
      // token. Output rate from live endpoints read 2026-10-29. Input rates and
      // per-resolution output tokens come from the Google pricing page
      // https://ai.google.dev/gemini-api/docs/pricing (read 2026-10-30), see
      // GEMINI_NANO_BANANA_OUTPUT_TOKEN_RULES.
      pricing: tokenPricing({
        outputUsd: 0.00003,
        inputImageUsd: 0.000002,
        inputTextUsd: 0.000001,
        outputTokenRules: GEMINI_NANO_BANANA_OUTPUT_TOKEN_RULES,
        referenceTokens: 258,
        billing: geminiBilling({
          outputTokens: {
            kind: 'anchors',
            exact: { '1K': 1300 },
            // Existing GNANO ratios 1680 / 1120 and 3780 / 1120 scale from 1K.
            scaled: { '2K': 1950, '4K': 4387.5 },
            approximateReason:
              'Nano Banana 2.1 2K and 4K output tokens are scaled from the 1K anchor',
          },
          inputImage: null,
          inputText: null,
        }),
      }),
    },
  ],
}
