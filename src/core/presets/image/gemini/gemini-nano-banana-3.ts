import {
  IMAGE_PROMPT_MAX_CHARS,
  IMAGE_REFERENCE_LIMITS,
  imageBackgroundOptions,
  imageResolutionOptions,
  tokenPricing,
} from '../../common/options'
import type { ImagePreset } from '../types'
import { GEMINI_FAMILY, GEMINI_NANO_BANANA_OUTPUT_TOKEN_RULES, geminiBilling } from './family'

export const GEMINI_NANO_BANANA_3: ImagePreset = {
  ...GEMINI_FAMILY,
  id: 'gemini-nano-banana-3',
  title: 'Nano Banana 3',
  description: 'Gemini image model with 1K to 8K output and up to 14 references.',
  resolutions: imageResolutionOptions(['1K', '2K', '4K', '8K']),
  defaultResolution: '1K',
  backgrounds: imageBackgroundOptions(['auto', 'transparent', 'opaque']),
  defaultBackground: 'auto',
  params: [...GEMINI_FAMILY.params, 'resolution', 'background'],
  maxN: 1,
  referenceMax: 14,
  referenceLimits: IMAGE_REFERENCE_LIMITS,
  promptMaxChars: IMAGE_PROMPT_MAX_CHARS,
  bindings: [
    {
      provider: 'openrouter',
      modelId: 'google/gemini-nano-banana-3',
      // $0.00004 output, $0.000002 image input and $0.000001 text input, the live
      // SKU. Record c0d5742d on 2026-12-14 billed 0.0507 for 1120 output tokens
      // plus three input images (source, guide and area ref), so each input
      // image is about 983 tokens, not the old flat 258.
      // Source: openrouter.ai model page, retrieved 2026-12-12 (live blocked in sandbox).
      pricing: tokenPricing({
        outputUsd: 0.00003,
        inputImageUsd: 0.000002,
        inputTextUsd: 0.000001,
        outputTokenRules: GEMINI_NANO_BANANA_OUTPUT_TOKEN_RULES,
        referenceTokens: 983,
        billing: geminiBilling({
          outputTokens: {
            kind: 'anchors',
            exact: { '1K': 1500, '2K': 2100 },
            // 4K scales by the GNANO rule ratio 3780 / 1680. 8K is 4x the 4K
            // pixel area, so it scales from 4K by the output pixel ratio.
            scaled: { '4K': 4725, '8K': 18900 },
            approximateReason:
              'Nano Banana 3 4K and 8K output tokens are scaled from the 2K anchor',
          },
          inputImage: null,
          inputText: null,
        }),
      }),
    },
  ],
}
